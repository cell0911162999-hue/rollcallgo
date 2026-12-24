/**
 * 以 PGlite（瀏覽器版 PostgreSQL）實際執行 migration，驗證 RLS 與寫入函式。
 * auth 結構與預設授權為模擬 Supabase 的最小版本，不等於在真實 Supabase 上驗證過。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'

const DIRECTOR = '00000000-0000-0000-0000-00000000000d'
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
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create publication supabase_realtime;
  `)
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(file, dir), 'utf8'))
  // 涵蓋執行當日，讓使用 now() 的函式可測；全部日期視為實習日
  await db.exec(`
    insert into auth.users values ('${DIRECTOR}'), ('${STRANGER}');
    insert into public.interns (id, code, name, class_name, roster_since, public_consent) values
      ('${A}', 'T1', '測試甲', '101', '2020-01-01', true), ('${B}', 'T2', '測試乙', '102', '2020-01-01', false);
    insert into public.intern_contacts values ('${A}', '0900000001', 'a@example.com'), ('${B}', '0900000002', 'b@example.com');
    insert into public.directors values ('${DIRECTOR}');
  `)
}, 30_000)

beforeEach(() => db.exec('begin'))
afterEach(() => db.exec('rollback'))

async function as(user: string | null) {
  await db.exec('reset role')
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
  await db.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
}
/** Edge Function 使用的角色 */
const edge = async () => { await db.exec('reset role; set local role service_role') }
const admin = () => db.exec('reset role')
const rows = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows

/** 預期失敗的語句以 savepoint 包住，避免整個交易中止 */
async function fails(sql: string, pattern: RegExp, params: unknown[] = []) {
  await db.exec('savepoint s')
  await expect(db.query(sql, params)).rejects.toThrow(pattern)
  await db.exec('rollback to savepoint s')
}

const TABLES = ['app_environment', 'settings', 'interns', 'intern_contacts', 'directors', 'attendance_records', 'contact_logs', 'audit_log']
const PUBLIC_CALLS = [`public.consume_rate_limit('k', 1, 1)`, 'public.public_info()', 'public.public_classes()', `public.public_interns('101')`, `public.public_check_in('${A}', 25.05, 121.55, 10)`]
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
    for (const f of [...PUBLIC_CALLS, 'public.server_now()']) await fails(`select ${f}`, /permission denied/)
  })
  it('已登入但不是主任者看不到資料，也不能呼叫主任函式', async () => {
    await as(STRANGER)
    for (const t of TABLES) expect(await rows(`select * from public.${t}`), t).toEqual([])
    await fails(`select public.set_attendance($1, '2027-03-24', 'present', 'x')`, /只有人事主任/, [A])
    await fails(`select public.save_intern('{}')`, /只有人事主任/)
    await fails(`select public.import_interns('[]')`, /只有人事主任/)
    await fails(`select public.set_intern_active($1, false)`, /只有人事主任/, [A])
    await fails(`select public.log_contact($1)`, /只有人事主任/, [A])
    await fails(`select public.save_settings('x','2027-01-01','2027-01-02','{}','{}','07:00','08:00','09:00',0,0,50,50)`, /只有人事主任/)
  })
  it('主任可讀全部', async () => {
    await as(DIRECTOR)
    expect(await rows('select * from public.interns')).toHaveLength(2)
    expect(await rows('select * from public.intern_contacts')).toHaveLength(2)
    expect((await rows('select * from public.audit_log')).length).toBeGreaterThan(0)
  })
  it('主任不能直接寫表、呼叫內部函式或繞過 Edge Function 簽到', async () => {
    await as(DIRECTOR)
    for (const t of TABLES) {
      await fails(`insert into public.${t} default values`, /permission denied/)
      await fails(`delete from public.${t}`, /permission denied/)
    }
    await fails(`update public.attendance_records set status = 'present'`, /permission denied/)
    await fails(`insert into public.directors values ('${STRANGER}')`, /permission denied/)
    for (const f of PUBLIC_CALLS) await fails(`select ${f}`, /permission denied/)
    await fails(`select private.check_in_at($1, 25.05, 121.55, 10, now())`, /permission denied/, [A])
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
  it('定位異常可由校內簽到取代一次，稽核保留原紀錄', async () => {
    const again = 'select private.check_in_at($1, $2, 121.55, 10, $3)'
    await checkInAt('07:45', 25.06)
    await fails(again, /已有出勤紀錄/, [A, 25.07, at('07:46')])
    expect((await checkInAt('07:55'))[0]).toMatchObject({ status: 'late', distance_m: 0, note: null })
    await fails(again, /已有出勤紀錄/, [A, 25.05, at('07:56')])
    expect(await rows('select * from public.attendance_records')).toHaveLength(1)
    expect((await rows(`select old_data ->> 'status' as s from public.audit_log order by id desc limit 1`))[0]!.s).toBe('gps_issue')
  })
  it('請假不會被簽到取代', async () => {
    await db.query(`insert into public.attendance_records (intern_id, date, status) values ($1, '2027-03-24', 'leave')`, [A])
    await fails('select private.check_in_at($1, 25.05, 121.55, 10, $2)', /已有出勤紀錄/, [A, at('07:30')])
  })
  it('同日不可重複簽到', async () => {
    await checkInAt('07:30')
    await fails('select private.check_in_at($1, 25.05, 121.55, 10, $2)', /已有出勤紀錄/, [A, at('07:31')])
  })
})

describe('免登入端', () => {
  it('只回傳同意公開者的識別碼與姓名', async () => {
    await edge()
    expect(await rows('select * from public.public_classes() as c')).toEqual([{ c: '101' }])
    expect(await rows(`select * from public.public_interns('101')`)).toEqual([{ id: A, label: '測試甲' }])
    expect(await rows(`select * from public.public_interns('102')`)).toEqual([])
    const [{ info }] = (await rows('select public.public_info() as info')) as [{ info: object }]
    expect(Object.keys(info).sort()).toEqual(['closes_at', 'is_internship_day', 'on_time_until', 'opens_at', 'school_name', 'server_now'])
  })
  it('同班同名時附上編號', async () => {
    await admin()
    await db.exec(`insert into public.interns (code, name, class_name, roster_since, public_consent) values ('T5', '測試甲', '101', '2020-01-01', true)`)
    await edge()
    expect((await rows(`select label from public.public_interns('101')`)).map((r) => r.label).sort()).toEqual(['測試甲（T1）', '測試甲（T5）'])
  })
  it('使用伺服器時間，只回傳本次結果，且不可重複', async () => {
    await openToday()
    await db.exec(`update public.settings set opens_at = '00:00', on_time_until = '23:59:59', closes_at = '23:59:59.999'`)
    await edge()
    const [{ r, now }] = (await rows('select public.public_check_in($1, 25.05, 121.55, 10) as r, to_jsonb(now()) as now', [A])) as [{ r: object; now: string }]
    expect(r).toEqual({ status: 'present', checked_in_at: now })
    await fails('select public.public_check_in($1, 25.05, 121.55, 10)', /已有出勤紀錄/, [A])
    await fails('select public.public_check_in($1, 25.05, 121.55, 10)', /找不到/, [B])
  })
  it('頻率限制達上限後拒絕，不同來源互不影響', async () => {
    await edge()
    const hit = async (key: string) => (await rows('select public.consume_rate_limit($1, 2, 60) as ok', [key]))[0]!.ok
    expect([await hit('a'), await hit('a'), await hit('a'), await hit('b')]).toEqual([true, true, false, true])
    await admin()
    await db.exec(`update private.rate_limits set at = at - interval '61 seconds'`)
    await edge()
    expect(await hit('a')).toBe(true)
  })
})

describe('主任補登與調整', () => {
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
  it('更新時未提供的欄位保留原值；新增者預設不公開', async () => {
    await as(DIRECTOR)
    await rows('select public.import_interns($1)', [JSON.stringify([
      { code: 'T1', name: '測試甲', class_name: '201' }, { code: 'T8', name: '新人', class_name: '101' },
    ])])
    expect(await rows(`select i.class_name, i.public_consent, c.email from public.interns i join public.intern_contacts c on c.intern_id = i.id where code in ('T1', 'T8') order by code`))
      .toEqual([{ class_name: '201', public_consent: true, email: 'a@example.com' }, { class_name: '101', public_consent: false, email: null }])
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
