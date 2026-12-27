/**
 * 免登入簽到的唯一入口（Supabase Edge Function）。
 *
 * 匿名使用者沒有任何資料表或資料庫函式的權限，只能透過這裡取得簽到所需的最少資料。
 * 金鑰由 Supabase 自動放入執行環境，不得寫進程式碼或前端。
 * 單一檔案且不使用外部套件，可直接在 Supabase 後台貼上部署；部署時須關閉 Verify JWT。
 */

declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (request: Request) => Promise<Response>): void
}

const DEFAULT_ORIGINS = 'https://cell0911162999-hue.github.io'
const MAX_BODY = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CLASS_NAME = /^[1-6][0-9]{2}$/
const TOKEN = /^[0-9a-f]{64}$/

/** 每分鐘上限。全校實習生可能共用同一個校內 IP，因此不能設得太低 */
const LIMITS = {
  readPerIp: 240, checkInPerIp: 60, checkInPerPerson: 10, checkInTotal: 300, extraPerIp: 120, extraPerPerson: 10,
  gardenPerIp: 240, gardenPerPerson: 20,
}

/** 可以直接顯示給使用者的錯誤 */
class PublicError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

const TOO_MANY = '操作太頻繁，請一分鐘後再試'

function secretKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>
  const key = keys.default ?? Object.values(keys)[0]
  if (!key) throw new Error('缺少後端金鑰')
  return key
}

async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const key = secretKey()
  const response = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', apikey: key,
      // 新式 sb_secret_ 金鑰不是 JWT，只能放在 apikey
      ...(key.split('.').length === 3 ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify(args),
  })
  const body = await response.json().catch(() => null)
  if (response.ok) return body
  // P0001：資料庫函式主動回報的中文訊息。其他錯誤可能含內部資訊，只記錄代碼
  if (body?.code === 'P0001') throw new PublicError(body.message, 409)
  throw new Error(`${name} ${response.status} ${body?.code ?? ''}`)
}

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')

async function hmac(text: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secretKey()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(text)))
}
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** 只保存加鹽雜湊，不保存 IP；資料庫會清除超過一天的計數 */
async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  return (await hmac(ip)).slice(0, 32)
}

/** 與簽到分開呼叫，簽到失敗時計數才不會還原 */
async function limit(key: string, max: number) {
  if (await rpc('consume_rate_limit', { p_key: key, p_limit: max, p_seconds: 60 }) !== true) throw new PublicError(TOO_MANY, 429)
}

async function limitExtra(requestId: unknown, client: string) {
  if (typeof requestId !== 'string' || !UUID.test(requestId)) throw new PublicError('請先完成今日簽到')
  await limit(`extra:${client}`, LIMITS.extraPerIp)
  await limit(`extra:${requestId.toLowerCase()}`, LIMITS.extraPerPerson)
}

/** 花園自己計數，輪詢再多也不會用掉簽到的額度 */
async function limitGarden(credential: string, client: string) {
  await limit(`garden:${client}`, LIMITS.gardenPerIp)
  await limit(`garden:${credential}`, LIMITS.gardenPerPerson)
}

/**
 * 以今天簽到的請求編號為憑。附上只能看共同花園的憑證，由請求編號推導，重送時不變；
 * 資料庫只收到雜湊，無法還原，也無法對應到個人。
 */
async function gardenWrite(name: string, requestId: unknown, client: string, args: Record<string, unknown> = {}) {
  if (typeof requestId !== 'string' || !UUID.test(requestId)) throw new PublicError('請先完成今日簽到')
  const id = requestId.toLowerCase()
  await limitGarden(id, client)
  const token = await hmac(`garden-read:${id}`)
  const result = await rpc(name, { p_request_id: id, p_token_hash: await sha256(token), ...args }) as { enabled: boolean }
  return result.enabled ? { ...result, read_token: token } : result
}

async function tokenHash(token: unknown, client: string): Promise<string> {
  if (typeof token !== 'string' || !TOKEN.test(token)) throw new PublicError('花園憑證已失效，請在下次簽到後重新開啟')
  const hash = await sha256(token)
  await limitGarden(hash, client)
  return hash
}

const actions: Record<string, (input: Record<string, unknown>, client: string) => Promise<unknown>> = {
  /** 首頁一次取得行事曆與班級，減少手機往返次數 */
  async info(_, client) {
    await limit(`read:${client}`, LIMITS.readPerIp)
    const [info, classes] = await Promise.all([rpc('public_info'), rpc('public_classes')])
    return { ...(info as object), classes }
  },
  async interns({ class_name }, client) {
    if (typeof class_name !== 'string' || !CLASS_NAME.test(class_name)) throw new PublicError('班級格式不正確')
    await limit(`read:${client}`, LIMITS.readPerIp)
    return rpc('public_interns', { p_class_name: class_name })
  },
  async check_in({ intern_id, request_id }, client) {
    if (typeof intern_id !== 'string' || !UUID.test(intern_id) || typeof request_id !== 'string' || !UUID.test(request_id)) {
      throw new PublicError('簽到資料格式不正確')
    }
    await limit(`check-in:${client}`, LIMITS.checkInPerIp)
    await limit(`person:${intern_id.toLowerCase()}`, LIMITS.checkInPerPerson)
    await limit('check-in:all', LIMITS.checkInTotal)
    return rpc('public_check_in', { p_intern_id: intern_id, p_request_id: request_id })
  },
  /** 心情與留言以簽到時的請求編號為憑，不傳送姓名或識別碼 */
  async mood({ request_id, score }, client) {
    await limitExtra(request_id, client)
    if (!Number.isInteger(score)) throw new PublicError('請選擇心情')
    return rpc('public_mood', { p_request_id: request_id, p_score: score })
  },
  async message({ request_id, body }, client) {
    await limitExtra(request_id, client)
    if (typeof body !== 'string' || !body.trim() || body.length > 200) throw new PublicError('請輸入 60 字以內的留言')
    return rpc('public_message', { p_request_id: request_id, p_body: body })
  },
  garden_today: ({ request_id }, client) => gardenWrite('public_garden_today', request_id, client),
  async garden_plant({ request_id, flower }, client) {
    if (typeof flower !== 'string' || !/^[a-z_]{1,20}$/.test(flower)) throw new PublicError('請選擇花種')
    return gardenWrite('public_garden_plant', request_id, client, { p_flower: flower })
  },
  /** 只回傳共同花園。今天簽到的請求編號或唯讀憑證皆可 */
  async garden_snapshot({ request_id, read_token }, client) {
    if (request_id === undefined) return rpc('public_garden_snapshot', { p_request_id: null, p_token_hash: await tokenHash(read_token, client) })
    if (typeof request_id !== 'string' || !UUID.test(request_id)) throw new PublicError('請先完成今日簽到')
    await limitGarden(request_id.toLowerCase(), client)
    return rpc('public_garden_snapshot', { p_request_id: request_id, p_token_hash: null })
  },
  async garden_final({ read_token }, client) {
    return rpc('public_garden_final', { p_token_hash: await tokenHash(read_token, client) })
  },
}

async function handle(request: Request): Promise<unknown> {
  if (request.method !== 'POST') throw new PublicError('不支援的請求', 405)
  const text = await request.text()
  if (text.length > MAX_BODY) throw new PublicError('請求內容過長', 413)
  let input: unknown
  try { input = JSON.parse(text) } catch { throw new PublicError('請求格式不正確') }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new PublicError('請求格式不正確')
  const { action, ...rest } = input as Record<string, unknown>
  if (typeof action !== 'string' || !Object.hasOwn(actions, action)) throw new PublicError('不支援的請求')
  return actions[action]!(rest, await clientKey(request))
}

Deno.serve(async (request) => {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? DEFAULT_ORIGINS).split(',').map((o) => o.trim())
  const origin = request.headers.get('origin')
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' }
  // 限制來源只能擋其他網站的網頁，擋不了直接呼叫；真正的把關是輸入檢查與頻率限制
  if (origin && !allowed.includes(origin)) return new Response(JSON.stringify({ error: '不允許的來源' }), { status: 403, headers })
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Headers'] = 'content-type, apikey'
    headers['Access-Control-Allow-Methods'] = 'POST'
    headers['Access-Control-Max-Age'] = '3600'
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  try {
    return new Response(JSON.stringify(await handle(request)), { headers })
  } catch (error) {
    if (error instanceof PublicError) return new Response(JSON.stringify({ error: error.message }), { status: error.status, headers })
    // 不記錄請求內容，避免日誌留下個人資料
    console.error(error instanceof Error ? error.message : 'unknown')
    return new Response(JSON.stringify({ error: '系統暫時無法處理，請稍後再試' }), { status: 500, headers })
  }
})
