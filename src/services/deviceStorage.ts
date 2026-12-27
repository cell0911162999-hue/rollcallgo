/**
 * 只存在這台裝置的便利與紀念資料。任何人都能修改，不是身分憑證，也不是出勤紀錄；
 * 後端不會收到或信任這些內容。瀏覽器停用儲存空間時安靜略過。
 */
import { FLOWER_IDS, STAGE_IDS, type FlowerId, type StageId } from '../domain/gardenIds'
import type { AppMode, DateString } from '../domain/types'

const SELECTION = 'rollcallgo:last-selection'
const JOURNEY = 'rollcallgo:journey'
const SOUND_OFF = 'rollcallgo:sound-off'
const GARDEN = 'rollcallgo:garden'
const PENDING = 'rollcallgo:pending'

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* 無法儲存 */ }
}
function remove(key: string) {
  try { localStorage.removeItem(key) } catch { /* 無法存取 */ }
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

export interface MyFlower { flower: FlowerId; stage: StageId }

/**
 * 花園紀念：只能看共同花園的憑證，以及這台裝置上最後看到的花。
 * 依環境分開，測試與正式不會混用；依識別碼分開，換人時不會看到上一位的花。
 */
export const gardenKeepsake = {
  read(environment: AppMode, internId?: string): { readToken: string; mine: MyFlower | null } | null {
    const v = readGarden(environment)
    if (!v) return null
    const mine = internId ? v.flowers[internId] : undefined
    return { readToken: v.readToken, mine: mine && FLOWER_IDS.includes(mine.flower) && STAGE_IDS.includes(mine.stage) ? mine : null }
  },
  save(environment: AppMode, internId: string, readToken: string, mine: MyFlower | null) {
    const flowers = readGarden(environment)?.flowers ?? {}
    write(GARDEN, { environment, readToken, flowers: mine ? { ...flowers, [internId]: mine } : flowers })
  },
  clear: () => remove(GARDEN),
}

function readGarden(environment: AppMode): { readToken: string; flowers: Record<string, MyFlower> } | null {
  const v = read(GARDEN) as { environment?: unknown; readToken?: unknown; flowers?: unknown } | null
  if (!v || typeof v !== 'object' || v.environment !== environment || typeof v.readToken !== 'string') return null
  return { readToken: v.readToken, flowers: v.flowers && typeof v.flowers === 'object' ? v.flowers as Record<string, MyFlower> : {} }
}

export const soundOff = {
  read: () => read(SOUND_OFF) === true,
  save: (off: boolean) => (off ? write(SOUND_OFF, true) : remove(SOUND_OFF)),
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
