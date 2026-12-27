/**
 * 對實際執行中的本機 Supabase 測試：Edge Function、Auth、RLS、Realtime 與前端連線層。
 * 只在設定 SUPABASE_LIVE_URL 時執行，會改動資料，因此只允許連到本機。執行方式見 README。
 */
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const url = process.env.SUPABASE_LIVE_URL ?? ''
const publicKey = process.env.SUPABASE_LIVE_PUBLISHABLE_KEY ?? ''
const secretKey = process.env.SUPABASE_LIVE_SECRET_KEY ?? ''
if (url && !/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error('這組測試會改動資料，只能連到本機 Supabase')

vi.stubEnv('VITE_SUPABASE_URL', url)
vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', publicKey)
vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' })

const password = crypto.randomUUID()
const accounts = { director: 'director@rollcallgo.invalid', stranger: `stranger-${Date.now()}@example.test` }
const origin = 'http://localhost:4173'
const post = (body: unknown, headers: Record<string, string> = {}) => fetch(`${url}/functions/v1/public-api`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', apikey: publicKey, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

describe.skipIf(!url)('本機 Supabase', () => {
  const admin = url ? createClient(url, secretKey, { auth: { persistSession: false } }) : null!
  const anon = url ? createClient(url, publicKey, { auth: { persistSession: false } }) : null!
  let server: Awaited<typeof import('../../src/services/supabaseServer')> extends { createSupabaseServer(): infer S } ? S : never
  let person: { id: string; name: string }
  let requestId: string

  beforeAll(async () => {
    server = (await import('../../src/services/supabaseServer')).createSupabaseServer()
    for (const email of Object.values(accounts)) {
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (error) throw error
      ids.push(data.user.id)
    }
  })
  const ids: string[] = []
  afterAll(async () => { if (url) for (const id of ids) await admin.auth.admin.deleteUser(id) })

  it('匿名使用者讀不到任何資料表，也不能直接呼叫資料庫函式或註冊', async () => {
    for (const table of ['interns', 'attendance_records', 'audit_log', 'settings', 'directors', 'day_closures', 'app_environment']) {
      const { data, error } = await anon.from(table).select('*')
      expect(error?.code, table).toBe('42501')
      expect(data).toBeNull()
    }
    for (const [fn, args] of [
      ['public_check_in', { p_intern_id: crypto.randomUUID(), p_request_id: crypto.randomUUID() }],
      ['public_interns', { p_class_name: '101' }], ['set_roster_public', { p_value: true }], ['server_now', {}],
    ] as const) expect((await anon.rpc(fn, args)).error, fn).toBeTruthy()
    expect((await anon.auth.signUp({ email: 'x@example.test', password })).error).toBeTruthy()
    const { error } = await admin.from('interns').select('*')
    expect(error?.code, 'service_role 也只能使用公開函式').toBe('42501')
  })

  it('Edge Function 拒絕不合規的請求，且不透露內部錯誤', async () => {
    expect((await post({ action: 'info' }, { Origin: 'https://evil.example' })).status).toBe(403)
    expect((await post({ action: 'info' }, { Origin: origin })).status).toBe(200)
    expect((await post('{')).status).toBe(400)
    expect((await post('x'.repeat(2000))).status).toBe(413)
    expect((await post({ action: 'constructor' })).status).toBe(400)
    expect((await post({ action: 'interns', class_name: "101' or 1=1" })).status).toBe(400)
    expect((await post({ action: 'check_in', intern_id: 'x', request_id: 'y' })).status).toBe(400)
    const unknown = await post({ action: 'check_in', intern_id: crypto.randomUUID(), request_id: crypto.randomUUID() })
    expect([unknown.status, await unknown.json()]).toEqual([409, { error: '找不到這位實習生，請重新選擇或洽人事主任' }])
  })

  it('公開端只有最少欄位；簽到可重送、不重複', async () => {
    const info = await server.public.getInfo()
    expect(info).toMatchObject({ environment: 'test', isInternshipDay: true, classes: ['101', '102', '201', '202'] })
    const list = await server.public.listInterns('101')
    expect(Object.keys(list[0]!).sort()).toEqual(['id', 'name'])
    person = list[0]!
    requestId = crypto.randomUUID()
    const request = { internId: person.id, requestId }
    // 同時送出三次，模擬連點與重送
    const [first, ...rest] = await Promise.all([1, 2, 3].map(() => server.public.checkIn(request)))
    rest.forEach((r) => expect(r).toEqual(first))
    expect(Math.abs(Date.now() - new Date(first!.checkedInAt).getTime())).toBeLessThan(10_000)
    await expect(server.public.checkIn({ ...request, requestId: crypto.randomUUID() })).rejects.toThrow('今日已有出勤紀錄')
  })

  it('心情與留言須持有當日簽到的請求編號', async () => {
    await expect(server.public.sendMood(crypto.randomUUID(), 5)).rejects.toThrow('請先完成今日簽到')
    await expect(server.public.sendMessage(crypto.randomUUID(), '加油')).rejects.toThrow('請先完成今日簽到')
    for (const fn of ['public_mood', 'public_message', 'day_pulse']) expect((await anon.rpc(fn)).error, fn).toBeTruthy()
    await Promise.all([1, 2, 3].map(() => server.public.sendMood(requestId, 4)))
    await expect(server.public.sendMessage(requestId, '打給我 0912-345-678')).rejects.toThrow('不要包含電話')
    expect(await server.public.sendMessage(requestId, '大家加油！')).toEqual(['大家加油！'])
    expect(await server.public.sendMessage(requestId, '第二則')).toEqual(['大家加油！'])
  })

  it('花園預設關閉；開啟後憑今天的簽到種花，兩支手機同時選種只有一種成立', async () => {
    const { execFileSync } = await import('node:child_process')
    const sql = (q: string) => execFileSync('docker', ['exec', 'supabase_db_rollcallgo', 'psql', '-U', 'postgres', '-qAtc', q]).toString().trim()
    expect(await server.public.gardenToday(requestId)).toBeNull()
    await expect(server.public.gardenPlant(requestId, 'tulip')).rejects.toThrow('沒有開放')
    sql('update public.settings set garden_enabled = true')

    expect(await server.public.gardenToday(requestId)).toMatchObject({ flower: null, stage: null })
    for (const bad of [crypto.randomUUID(), person.id]) await expect(server.public.gardenToday(bad)).rejects.toThrow('請先完成今日簽到')
    expect((await post({ action: 'garden_plant', request_id: requestId, flower: 'rose' })).status).toBe(409)
    expect((await post({ action: 'garden_plant', request_id: requestId, flower: "x' or 1=1" })).status).toBe(400)
    expect((await post({ action: 'garden_snapshot', intern_id: person.id })).status).toBe(400)

    const race = await Promise.allSettled((['tulip', 'daisy'] as const).map((f) => server.public.gardenPlant(requestId, f)))
    expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const mine = (await server.public.gardenToday(requestId))!
    expect(mine).toMatchObject({ stage: 'seed', watered: false, garden: { species: [], exportable: false, final: false } })
    const again = await Promise.all([1, 2, 3].map(() => server.public.gardenToday(requestId)))
    again.forEach((r) => expect(r).toEqual(mine))
    expect(sql('select waters from private.garden_plants')).toBe('1')

    const { readToken } = mine
    expect(await server.public.gardenSnapshot({ readToken })).toEqual(mine.garden)
    expect(await server.public.gardenSnapshot({ requestId })).toEqual(mine.garden)
    await expect(server.public.gardenSnapshot({ readToken: '0'.repeat(64) })).rejects.toThrow('憑證已失效')
    await expect(server.public.gardenFinal(readToken)).rejects.toThrow('還沒盛開')
    // 唯讀憑證不能當成簽到憑證
    expect((await post({ action: 'garden_plant', request_id: readToken, flower: 'tulip' })).status).toBe(400)
    expect(sql(`select count(*) from private.garden_tokens where token_hash = '${readToken}'`), '資料庫只有雜湊').toBe('0')
    for (const fn of ['public_garden_today', 'public_garden_plant', 'public_garden_snapshot', 'public_garden_final', 'set_garden_enabled']) {
      expect((await anon.rpc(fn)).error, fn).toBeTruthy()
    }
    const burst = await Promise.all(Array.from({ length: 24 }, () => post({ action: 'garden_snapshot', read_token: readToken })))
    expect(burst.map((r) => r.status)).toContain(429)
  })

  it('同一人短時間大量嘗試會被擋下', async () => {
    const target = (await server.public.listInterns('102'))[0]!
    const results = await Promise.all(Array.from({ length: 14 }, () => post({ action: 'check_in', intern_id: target.id, request_id: crypto.randomUUID() })))
    const codes = results.map((r) => r.status)
    expect(codes.filter((c) => c === 200)).toHaveLength(1)
    expect(codes.filter((c) => c === 429)).toHaveLength(4)
  })

  it('只有主任帳號能登入後台', async () => {
    await expect(server.signIn('wrong-password')).rejects.toThrow('密碼不正確')
    await expect(server.signIn(password)).rejects.toThrow('尚未設定完成')
    const stranger = createClient(url, publicKey, { auth: { persistSession: false } })
    await stranger.auth.signInWithPassword({ email: accounts.stranger, password })
    expect((await stranger.from('interns').select('*')).data).toEqual([])
    expect((await stranger.rpc('set_roster_public', { p_value: false })).error?.code).toBe('42501')
  })

  it('主任登入後可管理，並即時收到其他裝置的簽到', async () => {
    // directors 沒有任何 API 寫入途徑，只能由專案管理者以 SQL 新增
    const { execFileSync } = await import('node:child_process')
    execFileSync('docker', ['exec', 'supabase_db_rollcallgo', 'psql', '-U', 'postgres', '-qc', `insert into public.directors values ('${ids[0]}')`])
    const token = await server.signIn(password)
    const api = server.director(token)
    let snapshot = await api.load()
    expect(snapshot.environment).toBe('test')
    expect(snapshot.interns).toHaveLength(8)
    expect(snapshot.records.find((r) => r.internId === person.id)).toMatchObject({ status: 'present', source: 'self' })

    expect(snapshot.pulse).toMatchObject({ responses: 1, average: null, messages: [{ body: '大家加油！' }] })
    await api.removeMessage(snapshot.pulse.messages[0]!.id)
    expect((await api.load()).audit[0]).toMatchObject({ item: '移除一則留言', actor: '主任' })

    const status: boolean[] = []
    let changes = 0
    const stop = server.realtime.subscribe({ onStatus: (c) => status.push(c), onChange: () => { changes++ } })
    await vi.waitFor(() => { expect(status.at(-1)).toBe(true); expect(changes).toBeGreaterThan(0) }, 15_000)
    await new Promise((r) => setTimeout(r, 1500))
    const before = changes
    const other = (await server.public.listInterns('201'))[0]!
    await server.public.checkIn({ internId: other.id, requestId: crypto.randomUUID() })
    await vi.waitFor(() => expect(changes).toBeGreaterThan(before), 10_000)
    await server.realtime.reconnect()

    const today = snapshot.records.find((r) => r.internId === person.id)!.date
    await expect(api.setAttendance(person.id, today, 'leave', '腸胃炎')).rejects.toThrow('請選擇原因')
    await api.setAttendance(person.id, today, 'leave', '已通知請假')
    await expect(api.closeDay(false)).rejects.toThrow('請先確認仍有人未簽到')
    await api.closeDay(true)
    expect(await api.importInterns([{ className: '101', name: '測試新增' }, { className: '101', name: person.name }])).toBe(1)
    snapshot = await api.load()
    expect(snapshot.records.find((r) => r.internId === person.id)).toMatchObject({ status: 'leave', source: 'manual', checkInAt: expect.any(String) })
    expect(snapshot.closures).toHaveLength(1)
    expect(snapshot.audit.map((a) => a.item)).toEqual(expect.arrayContaining(['新增至名冊', '已簽到改為請假', '結案，5 人未簽到']))
    expect(JSON.stringify(snapshot.audit)).not.toContain(person.name)

    const late = (await server.public.listInterns('202'))[0]!
    await server.public.checkIn({ internId: late.id, requestId: crypto.randomUUID() })
    expect((await api.load()).closures, '結案後有人簽到會重新開啟').toHaveLength(0)

    await api.setRosterPublic(false)
    expect((await server.public.getInfo()).classes).toEqual([])
    await expect(server.public.checkIn({ internId: other.id, requestId: crypto.randomUUID() })).rejects.toThrow('目前未開放自助簽到')
    await expect(api.setArchived(true)).rejects.toThrow('實習結束後才能封存')
    await api.setRosterPublic(true)

    // 更改共用密碼：自己維持登入，其他裝置立即失效，舊密碼不能再用
    const { createSupabaseServer } = await import('../../src/services/supabaseServer')
    const phone = createSupabaseServer()
    const other2 = phone.director(await phone.signIn(password))
    await other2.load()
    await api.changePassword(`${password}-new`)
    await api.load()
    await expect(other2.load()).rejects.toThrow('登入已失效')
    await expect(phone.signIn(password)).rejects.toThrow('密碼不正確')
    stop()
    await server.signOut(token)
    await expect(api.load()).rejects.toThrow('登入已失效')
  }, 40_000)
})
