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
const accounts = { stranger: `stranger-${Date.now()}@example.test` }
const PIN = '482913'
const storage = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k),
})
/** 專案管理者在 SQL Editor 產生第一組啟用碼 */
async function firstCode(title: string) {
  const { execFileSync } = await import('node:child_process')
  return execFileSync('docker', ['exec', 'supabase_db_rollcallgo', 'psql', '-U', 'postgres', '-qtAc',
    `select private.issue_activation(id) from public.directors where title = '${title}'`]).toString().trim()
}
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
      ['public_interns', { p_class_name: '101' }], ['public_director_sign_in', { p_token: 'x', p_pin: PIN }], ['list_directors', {}], ['set_roster_public', { p_value: true }], ['server_now', {}],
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

  it('同一人短時間大量嘗試會被擋下', async () => {
    const target = (await server.public.listInterns('102'))[0]!
    const results = await Promise.all(Array.from({ length: 14 }, () => post({ action: 'check_in', intern_id: target.id, request_id: crypto.randomUUID() })))
    const codes = results.map((r) => r.status)
    expect(codes.filter((c) => c === 200)).toHaveLength(1)
    expect(codes.filter((c) => c === 429)).toHaveLength(4)
  })

  it('沒有綁定的裝置與一般帳號不能進入後台', async () => {
    expect(server.isActivated()).toBe(false)
    await expect(server.signIn(PIN)).rejects.toThrow('需要重新啟用')
    await expect(server.activate('AAAA-AAAA', PIN)).rejects.toThrow('啟用碼不正確或已過期')
    const probe = await post({ action: 'director_sign_in', token: 'a'.repeat(64), pin: PIN })
    expect(await probe.json()).toEqual({ revoked: true })
    const stranger = createClient(url, publicKey, { auth: { persistSession: false } })
    await stranger.auth.signInWithPassword({ email: accounts.stranger, password })
    expect((await stranger.from('interns').select('*')).data).toEqual([])
    expect((await stranger.rpc('set_roster_public', { p_value: false })).error?.code).toBe('42501')
  })

  it('主任以啟用碼綁定，之後用 6 碼登入；停用後立即失效', async () => {
    const { createSupabaseServer } = await import('../../src/services/supabaseServer')
    const code = await firstCode('主任一')
    const first = server.director(await server.activate(code, PIN))
    expect((await first.load()).directors.map((d) => [d.title, d.devices, d.self]).sort()).toEqual([['主任一', 1, true], ['主任三', 0, false], ['主任二', 0, false]])
    await expect(server.signIn('000001')).rejects.toThrow('還可以試 4 次')

    // 第二位主任的手機：各自的憑證與登入狀態
    const other = (await first.load()).directors.find((d) => d.title === '主任二')!
    const mine = new Map(storage)
    storage.clear()
    const phone = createSupabaseServer()
    const second = phone.director(await phone.activate(await first.issueActivation(other.id), '730518'))
    expect((await second.load()).directors.find((d) => d.self)).toMatchObject({ title: '主任二' })
    await second.renameDirector(other.id, '教務主任')
    await first.revokeDevices(other.id)
    await expect(second.load()).rejects.toThrow('登入已失效')
    await expect(phone.signIn('730518')).rejects.toThrow('需要重新啟用')
    expect(phone.isActivated()).toBe(false)
    const { audit } = await first.load()
    expect(audit[0]).toMatchObject({ actor: '主任一', item: '停用教務主任的手機' })
    expect(audit.map((a) => a.item)).toEqual(expect.arrayContaining(['更改主任職稱', '啟用教務主任的手機', '產生教務主任的啟用碼']))
    storage.clear()
    mine.forEach((v, k) => storage.set(k, v))
  }, 30_000)

  it('主任登入後可管理，並即時收到其他裝置的簽到', async () => {
    const token = await server.signIn(PIN)
    const api = server.director(token)
    let snapshot = await api.load()
    expect(snapshot.environment).toBe('test')
    expect(snapshot.interns).toHaveLength(8)
    expect(snapshot.records.find((r) => r.internId === person.id)).toMatchObject({ status: 'present', source: 'self' })

    expect(snapshot.pulse).toMatchObject({ responses: 1, average: null, messages: [{ body: '大家加油！' }] })
    await api.removeMessage(snapshot.pulse.messages[0]!.id)
    expect((await api.load()).audit[0]).toMatchObject({ item: '移除一則留言', actor: '主任一' })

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
    stop()
    await server.signOut(token)
    await expect(api.load()).rejects.toThrow('登入已失效')
  }, 40_000)
})
