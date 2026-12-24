/**
 * 只存在這台裝置的便利與紀念資料。任何人都能修改，不是身分憑證，也不是出勤紀錄；
 * 後端不會信任這些內容；例外是主任的裝置憑證，須搭配 6 碼由後端驗證。瀏覽器停用儲存空間時安靜略過。
 */
import type { DateString } from '../domain/types'

const SELECTION = 'rollcallgo:last-selection'
const JOURNEY = 'rollcallgo:journey'
const PENDING = 'rollcallgo:pending'
const DIRECTOR = 'rollcallgo:director-device'

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 無法儲存 */ }
}
function remove(key: string) {
  try { localStorage.removeItem(key) } catch { /* 無法存取 */ }
}

/** 主任裝置的隨機憑證。單獨持有不能登入，仍須輸入 6 碼 */
export const directorDevice = {
  read(): string | null {
    const v = read(DIRECTOR)
    return typeof v === 'string' ? v : null
  },
  save: (token: string) => write(DIRECTOR, token),
  clear: () => remove(DIRECTOR),
}

export interface LastSelection {
  className: string
  internId: string
}

export const lastSelection = {
  read(): LastSelection | null {
    const v = read(SELECTION)
    return v && typeof v === 'object' && 'className' in v && 'internId' in v
      ? { className: String(v.className), internId: String(v.internId) }
      : null
  },
  save: (value: LastSelection) => write(SELECTION, value),
  clear: () => remove(SELECTION),
}

const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)

function readJourney(): Record<string, DateString[]> {
  const v = read(JOURNEY)
  if (!v || typeof v !== 'object') return {}
  return Object.fromEntries(Object.entries(v).map(([id, dates]) => [id, Array.isArray(dates) ? dates.filter(isDate) : []]))
}

/** 旅程紀念：只存識別碼與日期，不存姓名、簽到時間或出勤狀態 */
export const journeyKeepsakes = {
  read: (internId: string): DateString[] => readJourney()[internId] ?? [],
  add(internId: string, date: DateString): DateString[] {
    const all = readJourney()
    const dates = [...new Set([...(all[internId] ?? []), date])].sort()
    write(JOURNEY, { ...all, [internId]: dates })
    return dates
  },
  clear: () => remove(JOURNEY),
}

/**
 * 尚未收到回應的請求編號。頁面重新載入後仍沿用同一編號，
 * 伺服器才能辨認是同一次簽到。
 */
export const pendingRequest = {
  idFor(internId: string, date: DateString): string {
    const v = read(PENDING)
    if (v && typeof v === 'object' && 'internId' in v && 'date' in v && 'requestId' in v
      && v.internId === internId && v.date === date && typeof v.requestId === 'string') return v.requestId
    const requestId = crypto.randomUUID()
    write(PENDING, { internId, date, requestId })
    return requestId
  },
  clear: () => remove(PENDING),
}
