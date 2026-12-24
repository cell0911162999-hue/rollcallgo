/**
 * 以 PGlite（瀏覽器版 PostgreSQL）實際執行 migration，驗證 RLS 與寫入函式。
 * auth 結構與預設授權為模擬 Supabase 的最小版本，不等於在真實 Supabase 上驗證過。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { evaluateLocation } from '../../src/domain/geofence'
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
    update public.settings set latitude = 0, longitude = 0;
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

const TABLES = ['app_environment', 'settings', 'interns', 'intern_contacts', 'directors', 'attendance_records', 'contact_logs', 'day_closures', 'audit_log']
const PUBLIC_CALLS = [`public.consume_rate_limit('k', 1, 1)`, 'public.public_info()', 'public.public_classes()', `public.public_interns('101')`, `public.public_check_in('${A}', '${REQ}', 0, 0, 10, null, false)`]
const at = (time: string, date = '2027-03-24') => `${date}T${time}+08:00`
const CHECK_IN = 'select private.check_in_at($1, $2, $3, 0, $4, $5, $6, $7) as r'
interface CheckIn { north?: number; acc?: number; failure?: string | null; accept?: boolean; date?: string; req?: string }
const params = (time: string, o: CheckIn = {}) =>
  [A, o.req ?? REQ, (o.north ?? 0) / 111_195, o.acc ?? 10, o.failure ?? null, o.accept ?? false, at(time, o.date)]
const checkInAt = async (time: string, o?: CheckIn) =>
  (await rows(CHECK_IN, params(time, o)))[0]!.r as { kind: string; verdict?: string; receipt?: { code: string; status: string } }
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
    await fails(`select public.close_day('', true)`, /只有人事主任/)
    await fails(`select public.save_settings('x','2027-01-01','2027-01-02','{}','{}','07:00','08:00','09:00',0,0,50,50,false)`, /只有人事主任/)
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
  it.each([['07:20:00', 'present'], ['07:50:00', 'present'], ['07:50:01', 'late'], ['08:40:00', 'late']])('%s 為 %s', async (time, status) => {
    const r = await checkInAt(time)
    expect(r.receipt).toMatchObject({ status, code: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/) })
  })
  it('時段外與非實習日拒絕', async () => {
    await fails(CHECK_IN, /才開放/, params('07:19:59'))
    await fails(CHECK_IN, /已截止/, params('08:40:01'))
    await fails(CHECK_IN, /不是實習日/, params('07:30', { date: '2027-03-27' }))
  })
  it.each([
    [{ north: 100, acc: 50 }, 'verified'], [{ north: 101, acc: 50 }, 'boundary'], [{ north: 200, acc: 50 }, 'boundary'],
    [{ north: 201, acc: 50 }, 'out_of_range'], [{ acc: 50.5 }, 'low_accuracy'],
    [{ failure: 'denied' }, 'denied'], [{ failure: 'timeout' }, 'timeout'],
  ] as [CheckIn, string][])('伺服器重新判定 %j 為 %s，與前端規則一致', async (o, verdict) => {
    const report = o.failure
      ? { kind: 'failed' as const, reason: o.failure as 'denied' }
      : { kind: 'position' as const, latitude: (o.north ?? 0) / 111_195, longitude: 0, accuracyM: o.acc! }
    const fence = { latitude: 0, longitude: 0, radiusM: 150, maxAccuracyM: 50, locationConfirmed: false }
    expect(evaluateLocation(report, fence).verdict).toBe(verdict)
    const r = await checkInAt('07:30', o)
    if (verdict === 'verified') expect(r.receipt!.status).toBe('present')
    else {
      expect(r).toEqual({ kind: 'needs_review', verdict })
      expect(await records()).toEqual([])
    }
  })
  it('同意送出待確認時才寫入，且不含座標', async () => {
    expect((await checkInAt('07:30', { north: 900, accept: true })).receipt!.status).toBe('gps_issue')
    expect((await records())[0]).toMatchObject({ verdict: 'out_of_range', distance_m: 900, accuracy_m: 10 })
    expect(Object.keys((await records())[0]!)).not.toContain('latitude')
  })
  it('學校未設定座標時一律待確認', async () => {
    await db.exec('update public.settings set latitude = null, longitude = null')
    expect(await checkInAt('07:30')).toEqual({ kind: 'needs_review', verdict: 'not_configured' })
  })
  it('拒絕 NaN 與未知的失敗原因', async () => {
    await fails(CHECK_IN, /格式不正確/, [A, REQ, 'NaN', 10, null, true, at('07:30')])
    await fails(CHECK_IN, /格式不正確/, [A, REQ, 0, 'Infinity', null, true, at('07:30')])
    await fails(CHECK_IN, /格式不正確/, [A, REQ, null, null, null, true, at('07:30')])
    await fails(CHECK_IN, /格式不正確/, params('07:30', { failure: 'x', accept: true }))
  })
  it('同一請求重送回傳原憑證，截止後也一樣，且只有一筆', async () => {
    const first = await checkInAt('08:39')
    expect(await checkInAt('08:41')).toEqual(first)
    expect(await records()).toHaveLength(1)
    await fails(CHECK_IN, /已有出勤紀錄/, params('08:40', { req: REQ2 }))
  })
  it('定位異常可由校內簽到取代一次，稽核保留原紀錄', async () => {
    await checkInAt('07:45', { north: 900, accept: true })
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:46', { north: 900, accept: true, req: REQ2 }))
    expect((await checkInAt('07:55', { req: REQ2 })).receipt!.status).toBe('late')
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:56', { req: B }))
    expect(await records()).toHaveLength(1)
    expect((await rows(`select old_data ->> 'status' as s from public.audit_log order by id desc limit 1`))[0]!.s).toBe('gps_issue')
  })
  it('請假不會被簽到取代', async () => {
    await db.query(`insert into public.attendance_records (intern_id, date, status) values ($1, '2027-03-24', 'leave')`, [A])
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:30'))
  })
})

describe('免登入端', () => {
  it('只回傳同意公開者的識別碼與姓名', async () => {
    await edge()
    expect(await rows('select * from public.public_classes() as c')).toEqual([{ c: '101' }])
    expect(await rows(`select * from public.public_interns('101')`)).toEqual([{ id: A, label: '測試甲' }])
    expect(await rows(`select * from public.public_interns('102')`)).toEqual([])
    const [{ info }] = (await rows('select public.public_info() as info')) as [{ info: object }]
    expect(Object.keys(info).sort()).toEqual(['closes_at', 'days', 'is_internship_day', 'on_time_until', 'opens_at', 'school_name', 'server_now'])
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
    await db.exec(`update public.settings set opens_at = '00:00', on_time_until = '23:59:59', closes_at = '23:59:59.999'`)
    await edge()
    const call = 'select public.public_check_in($1, $2, 0, 0, 10, null, false) as r, to_jsonb(now()) as now'
    const [{ r, now }] = (await rows(call, [A, REQ])) as [{ r: object; now: string }]
    expect(r).toEqual({ kind: 'recorded', receipt: { code: expect.any(String), status: 'present', checked_in_at: now } })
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

describe('每日結案', () => {
  const CLOSE = `select private.close_day_at($1, $2, $3)`
  it('有異常時須等停止簽到、確認知悉並填備註', async () => {
    await admin()
    await fails(CLOSE, /停止簽到後/, ['x', true, at('08:40')])
    await fails(CLOSE, /請先確認/, ['x', false, at('08:41')])
    await fails(CLOSE, /請填寫備註/, [' ', true, at('08:41')])
    await rows(CLOSE, ['已通知導師', true, at('08:41')])
    expect(await rows('select note, unresolved from public.day_closures')).toEqual([{ note: '已通知導師', unresolved: 2 }])
    await fails(CLOSE, /今日已結案/, ['x', true, at('08:42')])
  })
  it('結案後修正出勤會重新開啟並留下稽核', async () => {
    const d = await openToday()
    await rows(`insert into public.day_closures (date, unresolved) values ($1, 2)`, [d])
    await as(DIRECTOR)
    await rows(`select public.set_attendance($1, $2, 'present', '補登')`, [A, d])
    expect(await rows('select * from public.day_closures')).toEqual([])
    expect(await rows(`select row_id, reason from public.audit_log where table_name = 'day_closures' and action = 'delete'`)).toEqual([{ row_id: d, reason: '補登' }])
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
    const call = (until: string, lat = 0, confirmed = false) => `select public.save_settings('學校','2027-03-15','2027-04-02','{}','{}','07:20','${until}','08:40',${lat},0,150,50,${confirmed})`
    await fails(call('07:00'), /設定內容不正確/)
    await rows(call('08:00'))
    expect((await rows('select on_time_until::text as t from public.settings'))[0]!.t).toBe('08:00:00')
    const confirmed = async () => (await rows('select location_confirmed as c from public.settings'))[0]!.c
    await rows(call('08:00', 1, true)) // 座標剛變更，不能同時確認
    expect(await confirmed()).toBe(false)
    await rows(call('08:00', 1, true))
    expect(await confirmed()).toBe(true)
  })
})
