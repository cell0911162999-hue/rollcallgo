/**
 * 以 PGlite（瀏覽器版 PostgreSQL）實際執行 migration，驗證 RLS 與寫入函式。
 * auth 結構與預設授權為模擬 Supabase 的最小版本，不等於在真實 Supabase 上驗證過。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'

const DIRECTOR = '00000000-0000-0000-0000-00000000000d'
const ALICE = '00000000-0000-0000-0000-0000000000a1'
const BOB = '00000000-0000-0000-0000-0000000000b1'
const STRANGER = '00000000-0000-0000-0000-0000000000c1'
const A = '10000000-0000-0000-0000-00000000000a'
const B = '10000000-0000-0000-0000-00000000000b'

let db: PGlite
const dir = new URL('../migrations/', import.meta.url)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create publication supabase_realtime;
  `)
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(file, dir), 'utf8'))
  // 涵蓋執行當日，讓使用 now() 的函式可測；全部日期視為實習日
  await db.exec(`
    insert into auth.users values ('${DIRECTOR}'), ('${ALICE}'), ('${BOB}'), ('${STRANGER}');
    insert into public.interns (id, code, name, class_name, roster_since) values
      ('${A}', 'T1', '測試甲', '101', '2020-01-01'), ('${B}', 'T2', '測試乙', '102', '2020-01-01');
    insert into public.intern_contacts values ('${A}', '0900000001', 'a@example.com'), ('${B}', '0900000002', 'b@example.com');
    insert into public.profiles values ('${DIRECTOR}', 'director', null), ('${ALICE}', 'intern', '${A}'), ('${BOB}', 'intern', '${B}');
  `)
}, 30_000)

beforeEach(() => db.exec('begin'))
afterEach(() => db.exec('rollback'))

async function as(user: string | null) {
  await db.exec('reset role')
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
  await db.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
}
const admin = () => db.exec('reset role')
const rows = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows

/** 預期失敗的語句以 savepoint 包住，避免整個交易中止 */
async function fails(sql: string, pattern: RegExp, params: unknown[] = []) {
  await db.exec('savepoint s')
  await expect(db.query(sql, params)).rejects.toThrow(pattern)
  await db.exec('rollback to savepoint s')
}

const TABLES = ['app_environment', 'settings', 'interns', 'intern_contacts', 'profiles', 'attendance_records', 'correction_requests', 'contact_logs', 'audit_log']
const at = (time: string, date = '2027-03-24') => `${date}T${time}+08:00`
const checkInAt = (time: string, lat: number | null = 25.05, acc: number | null = 10, date?: string) =>
  rows('select * from private.check_in_at($1, $2, 121.55, $3, $4)', [A, lat, acc, at(time, date)])
const today = async () => String((await rows(`select private.taipei_date(now())::text as d`))[0]!.d)
/** 讓「今天」成為實習日 */
async function openToday() {
  await admin()
  const d = await today()
  await db.exec(`update public.settings set makeup_days = array['${d}'::date]`)
  return d
}

describe('RLS', () => {
  it('所有 public 資料表都啟用 RLS', async () => {
    const list = await rows(`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`)
    expect(list.map((r) => r.relname).sort()).toEqual([...TABLES].sort())
    expect(list.every((r) => r.relrowsecurity)).toBe(true)
  })
  it('未登入者讀不到任何表，也不能呼叫函式', async () => {
    await as(null)
    for (const t of TABLES) await fails(`select * from public.${t}`, /permission denied/)
    await fails('select public.check_in()', /permission denied/)
    await fails('select public.server_now()', /permission denied/)
  })
  it('已登入但沒有角色者看不到任何資料', async () => {
    await as(STRANGER)
    for (const t of TABLES) expect(await rows(`select * from public.${t}`), t).toEqual([])
    await fails('select public.check_in()', /只有實習生/)
  })
  it('實習生只看得到自己，且讀不到聯絡資料、聯繫紀錄與稽核', async () => {
    await as(ALICE)
    expect((await rows('select id from public.interns')).map((r) => r.id)).toEqual([A])
    expect(await rows('select * from public.profiles')).toHaveLength(1)
    for (const t of ['intern_contacts', 'contact_logs', 'audit_log']) expect(await rows(`select * from public.${t}`), t).toEqual([])
  })
  it('主任可讀全部', async () => {
    await as(DIRECTOR)
    expect(await rows('select * from public.interns')).toHaveLength(2)
    expect(await rows('select * from public.intern_contacts')).toHaveLength(2)
    expect((await rows('select * from public.audit_log')).length).toBeGreaterThan(0)
  })
  it.each([['實習生', ALICE], ['主任', DIRECTOR]])('%s不能直接寫入任何表', async (_, user) => {
    await as(user)
    for (const t of TABLES) {
      await fails(`insert into public.${t} default values`, /permission denied/)
      await fails(`delete from public.${t}`, /permission denied/)
    }
    await fails(`update public.profiles set role = 'director'`, /permission denied/)
    await fails(`update public.attendance_records set status = 'present'`, /permission denied/)
  })
  it('實習生不能呼叫主任函式，也不能自訂簽到時間', async () => {
    await as(ALICE)
    await fails(`select public.set_attendance($1, '2027-03-24', 'present', 'x')`, /只有人事主任/, [A])
    await fails(`select public.review_correction($1, true)`, /只有人事主任/, [A])
    await fails(`select public.save_intern('{}')`, /只有人事主任/)
    await fails(`select public.import_interns('[]')`, /只有人事主任/)
    await fails(`select public.set_intern_active($1, false)`, /只有人事主任/, [A])
    await fails(`select public.log_contact($1)`, /只有人事主任/, [A])
    await fails(`select public.save_settings('x','2027-01-01','2027-01-02','{}','{}','07:00','08:00','09:00',0,0,50,50)`, /只有人事主任/)
    await fails(`select private.check_in_at($1, 25.05, 121.55, 10, now())`, /permission denied/, [A])
    await fails(`select private.apply_status($1, '2027-03-24', 'present', 'x')`, /permission denied/, [A])
  })
})

describe('簽到', () => {
  it.each([['07:20:00', 'present'], ['07:50:00', 'present'], ['07:50:01', 'late'], ['08:40:00', 'late']])('%s 為 %s', async (time, status) => {
    expect((await checkInAt(time))[0]!.status).toBe(status)
  })
  it('時段外與非實習日拒絕', async () => {
    const call = 'select private.check_in_at($1, 25.05, 121.55, 10, $2)'
    await fails(call, /才開放/, [A, at('07:19:59')])
    await fails(call, /已截止/, [A, at('08:40:01')])
    await fails(call, /不是實習日/, [A, at('07:30', '2027-03-27')])
  })
  it('伺服器計算距離並標示定位異常', async () => {
    const [far] = await checkInAt('07:30', 25.06)
    expect(far!.status).toBe('gps_issue')
    expect(far!.distance_m).toBeGreaterThan(1100)
    expect(far!.distance_m).toBeLessThan(1125)
  })
  it('精確度不足與拒絕授權皆為定位異常', async () => {
    expect((await checkInAt('07:30', 25.05, 101))[0]!.status).toBe('gps_issue')
    expect((await checkInAt('07:30', null, null, '2027-03-25'))[0]!.status).toBe('gps_issue')
  })
  it('拒絕 NaN 等異常定位值', async () => {
    await fails(`select private.check_in_at($1, 'NaN', 121.55, 10, $2)`, /格式不正確/, [A, at('07:30')])
    await fails(`select private.check_in_at($1, 25.05, 121.55, 'Infinity', $2)`, /格式不正確/, [A, at('07:30')])
  })
  it('同日不可重複簽到', async () => {
    await checkInAt('07:30')
    await fails('select private.check_in_at($1, 25.05, 121.55, 10, $2)', /已有出勤紀錄/, [A, at('07:31')])
  })
  it('公開函式使用伺服器時間，且只能替自己簽到', async () => {
    await openToday()
    await db.exec(`update public.settings set opens_at = '00:00', on_time_until = '23:59:59', closes_at = '23:59:59.999'`)
    await as(ALICE)
    const [r] = await rows('select r.intern_id, r.check_in_at = now() as server_time from public.check_in(25.05, 121.55, 10) r')
    expect(r).toEqual({ intern_id: A, server_time: true })
  })
})

describe('主任處理與更正申請', () => {
  it('調整狀態須填原因，保留原簽到時間並寫入稽核', async () => {
    const d = await openToday()
    await rows(`insert into public.attendance_records (intern_id, date, status, check_in_at, distance_m) values ($1, $2, 'gps_issue', now(), 900)`, [A, d])
    await as(DIRECTOR)
    await fails(`select public.set_attendance($1, $2, 'present', ' ')`, /原因/, [A, d])
    await rows(`select public.set_attendance($1, $2, 'present', '現場確認')`, [A, d])
    const [r] = await rows('select status, check_in_at is not null as kept, distance_m from public.attendance_records')
    expect(r).toEqual({ status: 'present', kept: true, distance_m: 900 })
    const [log] = await rows(`select actor, action, reason, old_data ->> 'status' as before, new_data ->> 'status' as after from public.audit_log order by id desc limit 1`)
    expect(log).toEqual({ actor: DIRECTOR, action: 'update', reason: '現場確認', before: 'gps_issue', after: 'present' })
  })
  it('改回未簽到時刪除紀錄，稽核保留原內容', async () => {
    const d = await openToday()
    await as(DIRECTOR)
    await rows(`select public.set_attendance($1, $2, 'leave', '病假')`, [A, d])
    await rows(`select public.set_attendance($1, $2, null, '誤登')`, [A, d])
    expect(await rows('select * from public.attendance_records')).toEqual([])
    expect((await rows(`select action, old_data ->> 'status' as s from public.audit_log order by id desc limit 1`))[0]).toEqual({ action: 'delete', s: 'leave' })
  })
  it('未來日期只能登記請假', async () => {
    await as(DIRECTOR)
    await admin()
    await db.exec(`update public.settings set makeup_days = array[(now() + interval '30 days')::date]`)
    const d = String((await rows(`select (now() + interval '30 days')::date::text as d`))[0]!.d)
    await as(DIRECTOR)
    await fails(`select public.set_attendance($1, $2, 'present', 'x')`, /只能登記請假/, [A, d])
    await rows(`select public.set_attendance($1, $2, 'leave', '事假')`, [A, d])
  })
  it('申請、審核與重複申請', async () => {
    const d = await openToday()
    await as(ALICE)
    const [{ id }] = (await rows(`select public.submit_correction($1, 'present', '忘記簽到') as id`, [d])) as [{ id: string }]
    await fails(`select public.submit_correction($1, 'late', '再送一次')`, /待審核/, [d])
    await fails(`select public.submit_correction('2099-01-01', 'present', 'x')`, /未來/)
    await as(BOB)
    expect(await rows('select * from public.correction_requests')).toEqual([])
    await as(DIRECTOR)
    await fails('select public.review_correction($1, false)', /退回時請填寫原因/, [id])
    await rows('select public.review_correction($1, true)', [id])
    await fails('select public.review_correction($1, true)', /已經審核過/, [id])
    expect((await rows('select intern_id, status, note from public.attendance_records'))[0]).toEqual({ intern_id: A, status: 'present', note: '更正申請：忘記簽到' })
  })
})

describe('名冊、設定與稽核', () => {
  it('匯入為單一交易，任一筆錯誤則全部不寫入', async () => {
    await as(DIRECTOR)
    const row = (code: string, class_name: string) => ({ code, name: '新人', class_name, phone: '0900000009' })
    await fails('select public.import_interns($1)', /T9 的資料格式/, [JSON.stringify([row('T8', '101'), row('T9', '一年一班')])])
    expect(await rows('select * from public.interns')).toHaveLength(2)
    await fails('select public.import_interns($1)', /重複或空白/, [JSON.stringify([row('T8', '101'), row('t8', '101')])])
    await rows('select public.import_interns($1)', [JSON.stringify([row('T8', '101'), row('t1', '201')])])
    expect((await rows(`select class_name from public.interns where code = 'T1'`))[0]!.class_name).toBe('201')
    expect(await rows('select * from public.interns')).toHaveLength(3)
  })
  it('稽核不含手機與信箱', async () => {
    await as(DIRECTOR)
    await rows('select public.save_intern($1, $2)', [JSON.stringify({ code: 'T1', name: '測試甲', class_name: '101', phone: '0911222333', email: 'new@example.com' }), A])
    const text = JSON.stringify(await rows('select * from public.audit_log'))
    expect(text).toContain('intern_contacts')
    expect(text).not.toMatch(/0911222333|new@example|0900000001|a@example/)
  })
  it('稽核不可竄改，管理者也一樣', async () => {
    await admin()
    await fails(`update public.audit_log set reason = 'x'`, /只能新增/)
    await fails('delete from public.audit_log', /只能新增/)
    await fails('truncate public.audit_log', /只能新增/)
  })
  it('設定順序錯誤時拒絕', async () => {
    await as(DIRECTOR)
    const call = (until: string) => `select public.save_settings('學校','2027-03-15','2027-04-02','{}','{}','07:20','${until}','08:40',25.05,121.55,150,100)`
    await fails(call('07:00'), /設定內容不正確/)
    await rows(call('08:00'))
    expect((await rows('select on_time_until::text as t from public.settings'))[0]!.t).toBe('08:00:00')
  })
})
