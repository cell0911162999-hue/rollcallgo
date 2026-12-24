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
const REQ = '20000000-0000-0000-0000-000000000001'
const REQ2 = '20000000-0000-0000-0000-000000000002'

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

const TABLES = ['app_environment', 'settings', 'interns', 'intern_contacts', 'directors', 'attendance_records', 'contact_logs', 'admin_notes', 'day_closures', 'audit_log']
const PUBLIC_CALLS = [`public.consume_rate_limit('k', 1, 1)`, 'public.public_info()', 'public.public_classes()', `public.public_interns('101')`, `public.public_check_in('${A}', '${REQ}')`]
const at = (time: string, date = '2027-03-24') => `${date}T${time}+08:00`
const CHECK_IN = 'select private.check_in_at($1, $2, $3) as r'
const params = (time: string, { date, req = REQ }: { date?: string; req?: string } = {}) => [A, req, at(time, date)]
const checkInAt = async (time: string, o?: { date?: string; req?: string }) =>
  (await rows(CHECK_IN, params(time, o)))[0]!.r as { code: string; checked_in_at: string }
const records = () => rows('select * from public.attendance_records')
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
    await fails(`select public.log_contact($1, 'waiting', '')`, /只有人事主任/, [A])
    await fails(`select public.save_note($1, '2027-03-24', 'x')`, /只有人事主任/, [A])
    await fails(`select public.close_day('', true)`, /只有人事主任/)
    await fails(`select public.save_settings('x','2027-01-01','2027-01-02','{}','{}','07:00','08:00')`, /只有人事主任/)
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
    await fails(CHECK_IN, /permission denied/, params('07:30'))
  })
})

describe('簽到', () => {
  it.each(['06:30:00', '07:30:00'])('%s 可簽到，沒有遲到狀態', async (time) => {
    expect(await checkInAt(time)).toEqual({ code: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/), checked_in_at: expect.any(String) })
    expect((await records())[0]).toMatchObject({ status: 'present' })
  })
  it('時段外與非實習日拒絕', async () => {
    await fails(CHECK_IN, /06:30 才開放/, params('06:29:59'))
    await fails(CHECK_IN, /已截止/, params('07:30:01'))
    await fails(CHECK_IN, /不是實習日/, params('07:00', { date: '2027-03-27' }))
  })
  it('同一請求重送回傳原憑證，截止後也一樣，且只有一筆', async () => {
    const first = await checkInAt('07:29')
    expect(await checkInAt('07:31')).toEqual(first)
    expect(await records()).toHaveLength(1)
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:30', { req: REQ2 }))
  })
  it.each(['leave', 'absent'])('%s 不會被簽到取代', async (status) => {
    await db.query(`insert into public.attendance_records (intern_id, date, status) values ($1, '2027-03-24', $2)`, [A, status])
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:00'))
  })
  it('資料表沒有任何定位欄位', async () => {
    expect(await rows(`select column_name from information_schema.columns where table_schema = 'public' and column_name ~ 'lat|lng|longitude|distance|accuracy'`)).toEqual([])
  })
})

describe('免登入端', () => {
  it('只回傳同意公開者的識別碼與姓名', async () => {
    await edge()
    expect(await rows('select * from public.public_classes() as c')).toEqual([{ c: '101' }])
    expect(await rows(`select * from public.public_interns('101')`)).toEqual([{ id: A, label: '測試甲' }])
    expect(await rows(`select * from public.public_interns('102')`)).toEqual([])
    const [{ info }] = (await rows('select public.public_info() as info')) as [{ info: object }]
    expect(Object.keys(info).sort()).toEqual(['closes_at', 'days', 'is_internship_day', 'opens_at', 'school_name', 'server_now'])
    expect((info as { days: string[] }).days).toHaveLength(15)
  })
  it('同班同名時附上編號', async () => {
    await admin()
    await db.exec(`insert into public.interns (code, name, class_name, roster_since, public_consent) values ('T5', '測試甲', '101', '2020-01-01', true)`)
    await edge()
    expect((await rows(`select label from public.public_interns('101')`)).map((r) => r.label).sort()).toEqual(['測試甲（T1）', '測試甲（T5）'])
  })
  it('使用伺服器時間，只回傳本次結果，且不可重複', async () => {
    await openToday()
    await db.exec(`update public.settings set opens_at = '00:00', closes_at = '23:59:59.999'`)
    await edge()
    const call = 'select public.public_check_in($1, $2) as r, to_jsonb(now()) as now'
    const [{ r, now }] = (await rows(call, [A, REQ])) as [{ r: object; now: string }]
    expect(r).toEqual({ code: expect.any(String), checked_in_at: now })
    await fails(call, /已有出勤紀錄/, [A, REQ2])
    await fails(call, /找不到/, [B, REQ])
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
    await rows(`insert into public.attendance_records (intern_id, date, status, check_in_at) values ($1, $2, 'present', now())`, [A, d])
    await as(DIRECTOR)
    await fails(`select public.set_attendance($1, $2, 'leave', ' ')`, /原因/, [A, d])
    await rows(`select public.set_attendance($1, $2, 'leave', '身體不適')`, [A, d])
    const [r] = await rows('select status, check_in_at is not null as kept from public.attendance_records')
    expect(r).toEqual({ status: 'leave', kept: true })
    const [log] = await rows(`select actor, action, reason, old_data ->> 'status' as before, new_data ->> 'status' as after from public.audit_log order by id desc limit 1`)
    expect(log).toEqual({ actor: DIRECTOR, action: 'update', reason: '身體不適', before: 'present', after: 'leave' })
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

describe('每日結案', () => {
  const CLOSE = `select private.close_day_at($1, $2, $3)`
  it('有異常時須等停止簽到、確認知悉並填備註', async () => {
    await admin()
    await fails(CLOSE, /截止後/, ['x', true, at('07:30')])
    await fails(CLOSE, /請先確認/, ['x', false, at('07:31')])
    await fails(CLOSE, /請填寫備註/, [' ', true, at('07:31')])
    await rows(CLOSE, ['已通知導師', true, at('07:31')])
    expect(await rows('select note, unresolved from public.day_closures')).toEqual([{ note: '已通知導師', unresolved: 2 }])
    await fails(CLOSE, /今日已結案/, ['x', true, at('07:32')])
  })
  it('結案後修正出勤會重新開啟並留下稽核', async () => {
    const d = await openToday()
    await rows(`insert into public.day_closures (date, unresolved) values ($1, 2)`, [d])
    await as(DIRECTOR)
    await rows(`select public.set_attendance($1, $2, 'present', '補登')`, [A, d])
    expect(await rows('select * from public.day_closures')).toEqual([])
    expect(await rows(`select row_id, reason from public.audit_log where table_name = 'day_closures' and action = 'delete'`)).toEqual([{ row_id: d, reason: '補登' }])
  })
  it('行政備註可更新與清除並留下稽核', async () => {
    await as(DIRECTOR)
    const save = `select public.save_note($1, '2027-03-24', $2)`
    await rows(save, [A, '第一版'])
    await rows(save, [A, '第二版'])
    expect(await rows('select text from public.admin_notes')).toEqual([{ text: '第二版' }])
    await rows(save, [A, ' '])
    expect(await rows('select * from public.admin_notes')).toEqual([])
    expect(await rows(`select action from public.audit_log where table_name = 'admin_notes' order by id`)).toEqual([{ action: 'insert' }, { action: 'update' }, { action: 'delete' }])
    await fails(save, /200 字/, [A, 'x'.repeat(201)])
  })
  it('聯繫紀錄須有有效結果', async () => {
    await as(DIRECTOR)
    await fails(`select public.log_contact($1, 'x', '')`, /格式不正確/, [A])
    await rows(`select public.log_contact($1, 'replied', ' 在路上 ')`, [A])
    expect(await rows('select result, note from public.contact_logs')).toEqual([{ result: 'replied', note: '在路上' }])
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
    const call = (closes: string) => `select public.save_settings('學校','2027-03-15','2027-04-02','{}','{}','06:30','${closes}')`
    await fails(call('06:00'), /設定內容不正確/)
    await rows(call('07:45'))
    expect((await rows('select closes_at::text as t from public.settings'))[0]!.t).toBe('07:45:00')
  })
})
