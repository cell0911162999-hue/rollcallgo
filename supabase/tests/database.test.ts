/**
 * 以 PGlite（瀏覽器版 PostgreSQL）實際執行 migration，驗證 RLS 與寫入函式。
 * auth 結構與預設授權為模擬 Supabase 的最小版本，不等於在真實 Supabase 上驗證過。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { REASONS } from '../../src/domain/attendance'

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
    create table auth.sessions (id uuid primary key, user_id uuid);
    create function auth.jwt() returns jsonb language sql stable as
      $$ select jsonb_build_object('session_id', auth.uid()) $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create publication supabase_realtime;
  `)
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(file, dir), 'utf8'))
  // 涵蓋執行當日，讓使用 now() 的函式可測；全部日期視為實習日
  await db.exec(`
    insert into auth.users values ('${DIRECTOR}'), ('${STRANGER}');
    -- 測試中以使用者識別碼兼作登入狀態的識別碼
    insert into auth.sessions select id, id from auth.users;
    insert into public.interns (id, name, class_name, active_from, inactive_since) values
      ('${A}', '測試甲', '101', '2020-01-01', null), ('${B}', '測試乙', '102', '2020-01-01', null);
    update public.settings set roster_public = true;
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

const TABLES = ['app_environment', 'settings', 'interns', 'directors', 'attendance_records', 'day_closures', 'audit_log']
const PUBLIC_CALLS = [`public.consume_rate_limit('k', 1, 1)`, 'public.public_info()', 'public.public_classes()', `public.public_interns('101')`, `public.public_check_in('${A}', '${REQ}')`]
const at = (time: string, date = '2027-03-24') => `${date}T${time}+08:00`
const CHECK_IN = 'select private.check_in_at($1, $2, $3) as r'
const params = (time: string, { date, req = REQ }: { date?: string; req?: string } = {}) => [A, req, at(time, date)]
const checkInAt = async (time: string, o?: { date?: string; req?: string }) =>
  (await rows(CHECK_IN, params(time, o)))[0]!.r as { checked_in_at: string }
const records = () => rows('select * from public.attendance_records')
const today = async () => String((await rows(`select private.taipei_date(now())::text as d`))[0]!.d)
/** 讓「今天」成為實習日 */
async function openToday() {
  await admin()
  const d = await today()
  await db.exec(`update public.settings set makeup_days = array['${d}'::date], end_date = greatest(end_date, '${d}'::date)`)
  return d
}

describe('後端角色的權限', () => {
  it('service_role 只能執行 public_* 與頻率限制，且不能讀寫資料表', async () => {
    const allowed = await rows(`select p.proname from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and has_function_privilege('service_role', p.oid, 'execute') order by 1`)
    expect(allowed.map((r) => r.proname)).toEqual([
      'consume_rate_limit', 'public_check_in', 'public_classes', 'public_info', 'public_interns', 'public_message', 'public_mood'])
    expect(await rows(`select 1 from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace
      and has_table_privilege('service_role', c.oid, 'select, insert, update, delete')`)).toEqual([])
  })
})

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
    for (const f of [
      `set_attendance('${A}', '2027-03-24', 'present', '其他行政原因')`, `save_intern('101', '新人')`, `import_interns('[]')`,
      `set_intern_active('${A}', false)`, 'close_day(true)', `save_settings('x','2027-01-01','2027-01-02','{}','{}')`,
      'set_roster_public(true)', 'day_pulse()', `remove_message('${A}')`, 'set_archived(true)', `delete_internship_data(true, '確認刪除')`,
    ]) await fails(`select public.${f}`, /只有人事主任/)
  })
  it('主任可讀全部', async () => {
    await as(DIRECTOR)
    expect(await rows('select * from public.interns')).toHaveLength(2)
    expect((await rows('select * from public.audit_log')).length).toBeGreaterThan(0)
  })
  it('登入狀態被撤銷後，未過期的權杖也立即失效', async () => {
    await admin()
    await db.exec('delete from auth.sessions')
    await as(DIRECTOR)
    expect(await rows('select * from public.interns')).toEqual([])
    await fails('select public.day_pulse()', /只有人事主任/)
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
  it('資料表只有必要欄位', async () => {
    const columns = async (t: string) => (await rows(`select column_name as c from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`, [t])).map((r) => r.c)
    expect(await columns('interns')).toEqual(['id', 'name', 'class_name', 'active_from', 'inactive_since'])
    expect(await columns('attendance_records')).toEqual(['id', 'intern_id', 'date', 'check_in_at', 'status', 'source', 'created_at', 'updated_at'])
    expect(await rows(`select table_name, column_name from information_schema.columns where table_schema in ('public', 'private')
      and column_name ~ 'phone|email|line|code|univers|photo|address|lat|lng|longitude|distance|device|agent|note|emergency'`)).toEqual([])
  })
})

describe('簽到', () => {
  it.each(['00:00:00', '07:31:00', '23:59:59'])('實習日 %s 可簽到，沒有截止與遲到', async (time) => {
    expect(await checkInAt(time)).toEqual({ checked_in_at: expect.any(String) })
    expect(await records()).toEqual([expect.objectContaining({ id: REQ, status: 'present', source: 'self' })])
  })
  it('非實習日拒絕', () => fails(CHECK_IN, /不是實習日/, params('07:00', { date: '2027-03-27' })))
  it('同一請求重送回傳原結果，且只有一筆', async () => {
    const first = await checkInAt('07:29')
    expect(await checkInAt('09:31')).toEqual(first)
    expect(await records()).toHaveLength(1)
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:30', { req: REQ2 }))
    await fails(CHECK_IN, /已有出勤紀錄/, [B, REQ, at('07:30')])
  })
  it.each(['leave', 'absent'])('%s 不會被簽到取代', async (status) => {
    await db.query(`insert into public.attendance_records (intern_id, date, status, source) values ($1, '2027-03-24', $2, 'manual')`, [A, status])
    await fails(CHECK_IN, /已有出勤紀錄/, params('07:00'))
  })
  it('結案後自助簽到會重新開啟該日', async () => {
    await rows(`insert into public.day_closures (date, unresolved) values ('2027-03-24', 1)`)
    await checkInAt('10:00')
    expect(await rows('select * from public.day_closures')).toEqual([])
  })
})

describe('免登入端', () => {
  it('只回傳識別碼與姓名', async () => {
    await edge()
    expect(await rows('select * from public.public_classes() as c')).toEqual([{ c: '101' }, { c: '102' }])
    expect(await rows(`select * from public.public_interns('101')`)).toEqual([{ id: A, name: '測試甲' }])
    const [{ info }] = (await rows('select public.public_info() as info')) as [{ info: object }]
    expect(Object.keys(info).sort()).toEqual(['days', 'environment', 'is_internship_day', 'school_name', 'server_now'])
    expect((info as { days: string[] }).days).toHaveLength(15)
  })
  it.each([
    ['停用姓名選單', 'roster_public = false', /未開放/],
    ['實習已結束', `start_date = '2020-01-01', end_date = '2020-01-31'`, /已結束/],
  ])('%s後不提供姓名，也不能簽到', async (_, change, error) => {
    await admin()
    await db.exec(`update public.settings set ${change}`)
    await edge()
    expect(await rows('select * from public.public_classes() as c')).toEqual([])
    expect(await rows(`select * from public.public_interns('101')`)).toEqual([])
    await fails('select public.public_check_in($1, $2)', error, [A, REQ])
  })
  it('使用伺服器時間，只回傳本次結果，且不可重複', async () => {
    await openToday()
    await db.exec(`update public.interns set inactive_since = '2020-02-01' where id = '${B}'`)
    await edge()
    const call = 'select public.public_check_in($1, $2) as r, to_jsonb(now()) as now'
    const [{ r, now }] = (await rows(call, [A, REQ])) as [{ r: object; now: string }]
    expect(r).toEqual({ checked_in_at: now })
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
  it('調整狀態須選原因，保留原簽到時間並寫入稽核', async () => {
    const d = await openToday()
    await rows(`insert into public.attendance_records (intern_id, date, status, check_in_at, source) values ($1, $2, 'present', now(), 'self')`, [A, d])
    await as(DIRECTOR)
    for (const bad of ['', '腸胃炎', '登記錯誤']) await fails(`select public.set_attendance($1, $2, 'leave', $3)`, /請選擇原因/, [A, d, bad])
    await rows(`select public.set_attendance($1, $2, 'leave', '已通知請假')`, [A, d])
    const [r] = await rows('select status, source, check_in_at is not null as kept from public.attendance_records')
    expect(r).toEqual({ status: 'leave', source: 'manual', kept: true })
    const [log] = await rows(`select actor, action, reason, changes -> 'status' ->> 0 as before, changes -> 'status' ->> 1 as after from public.audit_log order by id desc limit 1`)
    expect(log).toEqual({ actor: DIRECTOR, action: 'update', reason: '已通知請假', before: 'present', after: 'leave' })
  })
  it('改回未簽到時刪除紀錄，稽核保留原內容', async () => {
    const d = await openToday()
    await as(DIRECTOR)
    await rows(`select public.set_attendance($1, $2, 'leave', '已通知請假')`, [A, d])
    await rows(`select public.set_attendance($1, $2, null, '登記錯誤')`, [A, d])
    expect(await rows('select * from public.attendance_records')).toEqual([])
    expect((await rows(`select action, changes -> 'status' ->> 0 as s from public.audit_log order by id desc limit 1`))[0]).toEqual({ action: 'delete', s: 'leave' })
  })
  it('資料庫接受的原因與前端清單一致', async () => {
    await admin()
    for (const [status, reasons] of Object.entries(REASONS)) {
      for (const reason of reasons) {
        expect(await rows('select private.is_reason($1, $2) as ok', [status === 'missing' ? null : status, reason]), `${status} ${reason}`).toEqual([{ ok: true }])
      }
    }
  })
  it('未來日期只能登記請假', async () => {
    await as(DIRECTOR)
    await admin()
    await db.exec(`update public.settings set makeup_days = array[(now() + interval '30 days')::date]`)
    const d = String((await rows(`select (now() + interval '30 days')::date::text as d`))[0]!.d)
    await as(DIRECTOR)
    await fails(`select public.set_attendance($1, $2, 'present', '現場確認已到校')`, /只能登記請假/, [A, d])
    await rows(`select public.set_attendance($1, $2, 'leave', '已通知請假')`, [A, d])
  })
})

describe('每日結案', () => {
  it('有人未簽到時須確認知悉', async () => {
    await openToday()
    await as(DIRECTOR)
    await fails('select public.close_day(false)', /請先確認/)
    await rows('select public.close_day(true)')
    expect(await rows('select unresolved from public.day_closures')).toEqual([{ unresolved: 2 }])
    await fails('select public.close_day(true)', /今日已結案/)
  })
  it('結案後修正出勤會重新開啟並留下稽核', async () => {
    const d = await openToday()
    await rows(`insert into public.day_closures (date, unresolved) values ($1, 2)`, [d])
    await as(DIRECTOR)
    await rows(`select public.set_attendance($1, $2, 'present', '現場確認已到校')`, [A, d])
    expect(await rows('select * from public.day_closures')).toEqual([])
    expect(await rows(`select date::text, reason from public.audit_log where table_name = 'day_closures' and action = 'delete'`)).toEqual([{ date: d, reason: '現場確認已到校' }])
  })
})

describe('名冊、設定與稽核', () => {
  it('匯入為單一交易，只寫入班級與姓名，已在名冊者略過', async () => {
    await as(DIRECTOR)
    const load = 'select public.import_interns($1) as n'
    const row = (class_name: string, name: string) => ({ class_name, name, phone: '0900000009', email: 'x@example.com' })
    await fails(load, /格式不正確/, [JSON.stringify([row('101', '新人'), row('一年一班', '新人')])])
    await fails(load, /格式不正確/, [JSON.stringify([row('101', '0900000009')])])
    expect(await rows('select * from public.interns')).toHaveLength(2)
    expect(await rows(load, [JSON.stringify([row('101', '新人'), row('101', '測試甲'), row('101', '新人')])])).toEqual([{ n: 1 }])
    expect(JSON.stringify([await rows('select * from public.interns'), await rows('select * from public.audit_log')])).not.toMatch(/0900000009|x@example/)
  })
  it('同班同名須加註分辨；稽核不記錄姓名', async () => {
    await as(DIRECTOR)
    await fails(`select public.save_intern('101', '測試甲')`, /同名/)
    await rows(`select public.save_intern('201', '測試丙', $1)`, [A])
    expect(await rows(`select changes, intern_id from public.audit_log order by id desc limit 1`))
      .toEqual([{ intern_id: A, changes: { name: '已變更', class_name: ['101', '201'] } }])
    expect(JSON.stringify(await rows('select * from public.audit_log'))).not.toMatch(/測試/)
  })
  it('稽核不可竄改，管理者也一樣', async () => {
    await admin()
    await fails(`update public.audit_log set reason = 'x'`, /只能新增/)
    await fails('delete from public.audit_log', /只能新增/)
    await fails('truncate public.audit_log', /只能新增/)
  })
  it('設定順序錯誤時拒絕', async () => {
    await as(DIRECTOR)
    await fails(`select public.save_settings('學校','2027-04-02','2027-03-15','{}','{}')`, /設定內容不正確/)
    await rows(`select public.save_settings('學校','2027-03-15','2027-04-09','{}','{}')`)
    expect(await rows('select end_date::text as d from public.settings')).toEqual([{ d: '2027-04-09' }])
  })
})

describe('資料保存', () => {
  const REMOVE = 'select public.delete_internship_data($1, $2)'
  const end = async () => { await admin(); await db.exec(`update public.settings set start_date = '2020-01-01', end_date = '2020-01-31'`) }
  it('實習結束後才能封存；封存後唯讀，解除後可修改', async () => {
    await as(DIRECTOR)
    await fails('select public.set_archived(true)', /結束後才能封存/)
    await end()
    await as(DIRECTOR)
    await rows('select public.set_archived(true)')
    expect(await rows('select roster_public, archived_at is not null as archived from public.settings')).toEqual([{ roster_public: false, archived: true }])
    const edit = `select public.set_attendance('${A}', '2020-01-02', 'present', '現場確認已到校')`
    for (const f of [edit, `select public.save_intern('101', '新人')`, 'select public.set_roster_public(true)']) await fails(f, /已封存/)
    await rows('select public.set_archived(false)')
    await rows(edit)
  })
  it('刪除須先封存、確認備份並輸入文字；只留不含姓名的彙總', async () => {
    await end()
    await as(DIRECTOR)
    await rows(`select public.set_attendance('${A}', '2020-01-02', 'present', '現場確認已到校')`)
    await fails(REMOVE, /先封存/, [true, '確認刪除'])
    await rows('select public.set_archived(true)')
    await fails(REMOVE, /保存報表/, [false, '確認刪除'])
    await fails(REMOVE, /請輸入/, [true, '刪除'])
    await rows(REMOVE, [true, '確認刪除'])
    for (const t of ['interns', 'attendance_records', 'day_closures']) expect(await rows(`select * from public.${t}`), t).toEqual([])
    expect(await rows('select actor, action, changes from public.audit_log order by id desc limit 1'))
      .toEqual([{ actor: DIRECTOR, action: 'purge', changes: { interns: 2, records: 1 } }])
  })
})

describe('心情與留言', () => {
  /** 建立 n 位當日已簽到者，各選一個分數 */
  async function vote(scores: number[]) {
    await admin()
    for (const [i, score] of scores.entries()) {
      const { id } = (await rows(`with i as (insert into public.interns (name, class_name, active_from) values ('甲${i}', '30${i}', '2020-01-01') returning id)
        insert into public.attendance_records (intern_id, date, status, source, check_in_at)
        select id, private.taipei_date(now()), 'present', 'self', now() from i returning id`))[0]!
      await rows('select public.public_mood($1, $2)', [id, score])
      await rows('select public.public_message($1, $2)', [id, `加油${i}`])
    }
  }
  const pulse = async () => (await rows('select public.day_pulse() as p'))[0]!.p as { responses: number; average: number | null; messages: unknown[] }

  it('滿 3 人回覆才提供平均', async () => {
    await vote([5, 2])
    await as(DIRECTOR)
    expect(await pulse()).toMatchObject({ responses: 2, average: null })
  })
  it('平均四捨五入到小數一位；選擇與留言皆無法對應到個人', async () => {
    await vote([5, 4, 4])
    expect(Object.keys((await rows('select * from private.day_participation'))[0]!).sort()).toEqual(['message', 'mood', 'record_id'])
    expect(Object.keys((await rows('select * from private.day_messages'))[0]!).sort()).toEqual(['body', 'date', 'id'])
    expect(await rows(`select * from public.audit_log where table_name like 'day_m%'`)).toEqual([])
    await as(DIRECTOR)
    expect(await pulse()).toMatchObject({ responses: 3, average: 4.3 })
    for (const t of ['day_moods', 'day_messages', 'day_participation']) await fails(`select * from private.${t}`, /permission denied/)
  })
  it('刪除實習資料時一併清除', async () => {
    await vote([5, 4, 3])
    await db.exec(`update public.settings set start_date = '2020-01-01', end_date = '2020-01-31'`)
    await as(DIRECTOR)
    await rows('select public.set_archived(true)')
    await rows(`select public.delete_internship_data(true, '確認刪除')`)
    await admin()
    for (const t of ['day_moods', 'day_messages', 'day_participation']) expect(await rows(`select * from private.${t}`), t).toEqual([])
  })
})

describe('正式專案的全新安裝', () => {
  let fresh: PGlite
  beforeAll(async () => {
    fresh = new PGlite()
    await fresh.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key);
      create table auth.sessions (id uuid primary key, user_id uuid);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select null::jsonb $$;
    `)
    for (const file of readdirSync(dir).sort()) await fresh.exec(readFileSync(new URL(file, dir), 'utf8'))
    await fresh.exec(`update public.app_environment set name = 'official'`)
  }, 30_000)
  const one = async (sql: string) => (await fresh.query<Record<string, unknown>>(sql)).rows[0]

  it('名冊與紀錄是空的，姓名選單關閉，期間為十五個實習日', async () => {
    expect(await one(`select (select count(*)::int from public.interns) i, (select count(*)::int from public.attendance_records) a,
      (select count(*)::int from public.directors) d, (select roster_public from public.settings) r`)).toEqual({ i: 0, a: 0, d: 0, r: false })
    const info = (await one('select public.public_info() as v'))!.v as { environment: string; days: string[] }
    expect(info.environment).toBe('official')
    expect([info.days.length, info.days[0], info.days.at(-1)]).toEqual([15, '2027-03-15', '2027-04-02'])
    expect((await fresh.query('select * from public.public_classes()')).rows).toEqual([])
  })
  it('拒絕匯入虛構資料', async () => {
    await expect(fresh.exec(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'))).rejects.toThrow('不是測試環境')
  })
})
