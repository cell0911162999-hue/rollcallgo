import { createMockSnapshot, DEMO_DATE, DEMO_MOODS, DEMO_TIME, SAMPLE_IMPORT } from '../data/mock'
import {
  buildRows, hasEnded, internshipDays, isActive, isInternshipDay, REASONS, STATUS_LABEL, validateSettings,
} from '../domain/attendance'
import { briefing } from '../domain/briefing'
import { MIN_MOOD_RESPONSES, validateMessage } from '../domain/mood'
import { validatePin } from '../domain/pin'
import { validateDraft } from '../domain/roster'
import { toDateString } from '../domain/time'
import type { AdjustedStatus, AttendanceRecord, AuditEntry, InternDraft, Pulse } from '../domain/types'
import { DELETE_PHRASE, DeviceRevokedError, NetworkError, SessionError, type Demo, type DirectorApi, type PublicApi, type RealtimeListener, type Server } from './api'
import { clock } from './clock'
import { RateLimiter } from './rateLimiter'

const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const MAX_FAILURES = 5

function randomToken(bytes: number): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, '')
}

/**
 * 瀏覽器內的模擬後端：重新整理即還原，不對外傳輸，也不是安全機制。
 * 邊界刻意與正式版相同：公開端只有四個函式，主任端每次呼叫都檢查權杖。
 */
export function createMockServer(now: () => Date, realClock: () => number = Date.now): Server & { demo: Demo } {
  const { pulse, ...db } = createMockSnapshot()
  /** 與正式版相同：心情只累計人數，留言不存作者，另記錄哪些簽到已回覆過 */
  const moods = new Map<string, number[]>([[pulse.date, [...DEMO_MOODS]]])
  const messages = new Map([[pulse.date, pulse.messages]])
  const moodDone = new Set<string>()
  const messageDone = new Set<string>()
  let seq = 0
  /** 權杖對應的主任識別碼 */
  const sessions = new Map<string, string>()
  const activations = new Map<string, { code: string; expiresAt: number }>()
  /** 這個分頁所代表的裝置；正式版的憑證存在手機，資料庫只有雜湊 */
  let device: { directorId: string; pin: string; failures: number } | null = null
  const listeners = new Set<RealtimeListener>()
  let connected = true
  const changed = () => { if (connected) listeners.forEach((l) => l.onChange()) }
  const setConnected = (value: boolean) => {
    connected = value
    listeners.forEach((l) => l.onStatus(value))
  }
  const checkIns = new RateLimiter(10, 60_000, realClock)

  function audit(actor: string, item: string, detail: Pick<AuditEntry, 'internId' | 'date' | 'reason'> = {}) {
    db.audit.unshift({ id: `audit-${++seq}`, at: now().toISOString(), actor, item, ...detail })
  }

  const today = () => toDateString(now())
  const ended = () => hasEnded(today(), internshipDays(db.settings))
  const listed = () => db.retention.rosterPublic && !db.retention.archivedAt && !ended()
    ? db.interns.filter((i) => isActive(i, today())) : []

  function requireCheckedIn(requestId: string) {
    requireWritable()
    if (!db.records.some((r) => r.id === requestId && r.checkInAt && r.date === today())) throw new Error('請先完成今日簽到')
  }
  function pulseToday(): Pulse {
    const scores = moods.get(today()) ?? []
    return {
      date: today(), responses: scores.length, messages: messages.get(today()) ?? [],
      average: scores.length < MIN_MOOD_RESPONSES ? null : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10,
    }
  }

  /** 結案後該日出勤有變動時重新開啟 */
  function reopen(date: string, actor: string) {
    const index = db.closures.findIndex((c) => c.date === date)
    if (index < 0) return
    db.closures.splice(index, 1)
    audit(actor, '結案後出勤有變動，重新開啟', { date })
  }

  const publicApi: PublicApi = {
    async getInfo() {
      return {
        environment: 'test',
        classes: [...new Set(listed().map((i) => i.className))].sort(),
        schoolName: db.settings.schoolName,
        isInternshipDay: isInternshipDay(today(), db.settings), days: internshipDays(db.settings),
      }
    },
    async listInterns(className) {
      return listed().filter((i) => i.className === className)
        .map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'))
    },
    async checkIn({ internId, requestId }) {
      if (checkIns.waitMinutes('device')) throw new Error('操作太頻繁，請一分鐘後再試')
      checkIns.hit('device')

      const at = now()
      const date = toDateString(at)
      if (!requestId) throw new Error('簽到資料格式不正確')
      if (ended()) throw new Error('本次實習已結束')
      if (!db.retention.rosterPublic) throw new Error('目前未開放自助簽到，請洽人事主任')
      if (!listed().some((i) => i.id === internId)) throw new Error('找不到這位實習生，請重新選擇或洽人事主任')

      const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
      const previous = db.records[index]
      // 模擬時間往回調時，會留下「未來」的模擬紀錄，視為不存在
      const existing = previous && (!previous.checkInAt || new Date(previous.checkInAt) <= at) ? previous : undefined
      // 同一請求重送：回傳原結果
      if (existing?.id === requestId && existing.checkInAt) return { checkedInAt: existing.checkInAt }
      if (!isInternshipDay(date, db.settings)) throw new Error('今天不是實習日')
      // 訊息不透露既有紀錄是簽到、請假或缺席
      if (existing) throw new Error('今日已有出勤紀錄，不需重複簽到。如有疑問請洽人事主任')
      if (previous) db.records.splice(index, 1)

      const stamp = at.toISOString()
      const record: AttendanceRecord = {
        id: requestId, internId, date, status: 'present', checkInAt: stamp, source: 'self', createdAt: stamp, updatedAt: stamp,
      }
      db.records.push(record)
      audit('自助簽到', '已簽到', { internId, date })
      reopen(date, '自助簽到')
      changed()
      return { checkedInAt: stamp }
    },
    async sendMood(requestId, score) {
      requireCheckedIn(requestId)
      if (moodDone.has(requestId)) return
      moodDone.add(requestId)
      moods.set(today(), [...(moods.get(today()) ?? []), score])
      changed()
    },
    async sendMessage(requestId, body) {
      requireCheckedIn(requestId)
      const list = messages.get(today()) ?? []
      if (!messageDone.has(requestId)) {
        const error = validateMessage(body)
        if (error) throw new Error(error)
        messageDone.add(requestId)
        list.push({ id: crypto.randomUUID(), body: body.trim() })
        messages.set(today(), list)
        changed()
      }
      return list.map((m) => m.body)
    },
  }

  /** 目前操作者的職稱，每次呼叫前由權杖決定 */
  let DIRECTOR = ''
  const titleOf = (id: string) => db.directors.find((d) => d.id === id)?.title ?? '主任'
  function findDirector(id: string) {
    const target = db.directors.find((d) => d.id === id)
    if (!target) throw new Error('找不到這位主任')
    return target
  }
  function issueCode(directorId: string) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_CHARS[b & 31]).join('')
    activations.set(directorId, { code, expiresAt: realClock() + 24 * 3600_000 })
    return `${code.slice(0, 4)}-${code.slice(4)}`
  }
  function openSession(directorId: string) {
    const token = randomToken(32)
    sessions.set(token, directorId)
    return token
  }

  function requireWritable() {
    if (db.retention.archivedAt) throw new Error('資料已封存，請先到設定解除封存')
  }

  function applyStatus(internId: string, date: string, status: AdjustedStatus, reason: string) {
    if (!REASONS[status].includes(reason)) throw new Error('請選擇原因')
    const intern = db.interns.find((i) => i.id === internId)
    if (!intern || !isActive(intern, date)) throw new Error('這位實習生當天不在點名名冊中')
    if (!isInternshipDay(date, db.settings)) throw new Error('這天不是實習日')
    if (date > today() && status !== 'leave') throw new Error('未來日期只能登記請假')
    reopen(date, DIRECTOR)
    const before = buildRows(db, date, date, now()).find((r) => r.intern.id === internId)?.status
    const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
    const record = db.records[index]
    const stamp = now().toISOString()
    if (status === 'missing') {
      if (record) db.records.splice(index, 1)
    } else if (record) Object.assign(record, { status, source: 'manual', updatedAt: stamp })
    else db.records.push({ id: crypto.randomUUID(), internId, date, status, source: 'manual', createdAt: stamp, updatedAt: stamp })
    audit(DIRECTOR, `${before ? `${STATUS_LABEL[before]}改為` : '登記為'}${STATUS_LABEL[status]}`, { internId, date, reason })
  }

  /** 只取姓名與班級，忽略其他傳入欄位 */
  function add({ name, className }: InternDraft) {
    const id = crypto.randomUUID()
    db.interns.push({ id, name, className, activeFrom: today() })
    audit(DIRECTOR, '新增至名冊', { internId: id })
  }
  const sameName = (d: InternDraft) => db.interns.find((i) => i.className === d.className && i.name === d.name)
  function check(draft: InternDraft) {
    const errors = validateDraft(draft)
    if (errors.length) throw new Error(errors.join('；'))
  }

  const directorMethods: DirectorApi = {
    async issueActivation(id) {
      const { title } = findDirector(id)
      audit(DIRECTOR, `產生${title}的啟用碼`)
      return issueCode(id)
    },
    async renameDirector(id, title) {
      const target = findDirector(id)
      const next = title.trim()
      if (!next || next.length > 20 || /@|\d{4}/.test(next)) throw new Error('職稱請在 20 字以內，且不要包含電話或帳號')
      if (db.directors.some((d) => d !== target && d.title === next)) throw new Error('已有相同的職稱')
      if (target.title === next) return
      target.title = next
      audit(DIRECTOR, '更改主任職稱')
    },
    async revokeDevices(id) {
      const target = findDirector(id)
      target.devices = 0
      activations.delete(id)
      if (device?.directorId === id) device = null
      for (const [token, owner] of sessions) if (owner === id) sessions.delete(token)
      audit(DIRECTOR, `停用${target.title}的手機`)
    },
    async load() {
      return structuredClone({ ...db, pulse: pulseToday() })
    },
    async setAttendance(internId, date, status, reason) {
      requireWritable()
      applyStatus(internId, date, status, reason)
    },
    async saveIntern(draft, id) {
      requireWritable()
      check(draft)
      const duplicate = sameName(draft)
      if (duplicate && duplicate.id !== id) throw new Error('同班已有同名者。若是不同人，請在姓名後加註以便分辨')
      const target = db.interns.find((i) => i.id === id)
      if (!target) return add(draft)
      const item = [target.name !== draft.name && '姓名', target.className !== draft.className && '班級'].filter(Boolean).join('與')
      if (!item) return
      Object.assign(target, { name: draft.name, className: draft.className })
      audit(DIRECTOR, `更新名冊${item}`, { internId: target.id })
    },
    async importInterns(drafts) {
      requireWritable()
      drafts.forEach(check)
      const fresh = drafts.filter((d, i) => !sameName(d) && drafts.findIndex((x) => x.className === d.className && x.name === d.name) === i)
      fresh.forEach(add)
      return fresh.length
    },
    async removeMessage(id) {
      requireWritable()
      const list = messages.get(today()) ?? []
      if (!list.some((m) => m.id === id)) throw new Error('這則留言已經移除')
      messages.set(today(), list.filter((m) => m.id !== id))
      audit(DIRECTOR, '移除一則留言', { date: today() })
    },
    async setInternActive(id, active) {
      requireWritable()
      const intern = db.interns.find((i) => i.id === id)
      if (!intern) throw new Error('找不到這位實習生')
      if (active) delete intern.inactiveSince
      else intern.inactiveSince = today()
      audit(DIRECTOR, active ? '啟用' : '停用', { internId: id })
    },
    async saveSettings(settings) {
      requireWritable()
      const errors = validateSettings(settings)
      if (errors.length) throw new Error(errors.join('；'))
      db.settings = structuredClone(settings)
      audit(DIRECTOR, '更新設定')
    },
    async closeDay(acknowledgeUnresolved) {
      requireWritable()
      const at = now()
      const date = today()
      if (db.closures.some((c) => c.date === date)) throw new Error('今日已結案')
      const day = briefing(buildRows(db, date, date, at))
      if (!day.expected) throw new Error('今天沒有需要點名的實習生')
      if (day.missing && !acknowledgeUnresolved) throw new Error('請先確認仍有人未簽到')
      db.closures.push({ date, closedAt: at.toISOString(), unresolved: day.missing })
      audit(DIRECTOR, `結案${day.missing ? `，${day.missing} 人未簽到` : ''}`, { date })
    },
    async setRosterPublic(value) {
      requireWritable()
      db.retention.rosterPublic = value
      audit(DIRECTOR, value ? '開放簽到頁姓名選單' : '停用簽到頁姓名選單')
    },
    async setArchived(value) {
      if (value && !ended()) throw new Error('實習結束後才能封存')
      db.retention = value ? { rosterPublic: false, archivedAt: now().toISOString() } : { rosterPublic: false }
      audit(DIRECTOR, value ? '封存實習資料' : '解除封存')
    },
    async deleteInternshipData(backupConfirmed, confirmation) {
      if (!db.retention.archivedAt) throw new Error('請先封存，再刪除資料')
      if (!backupConfirmed) throw new Error('請先確認已匯出並保存報表')
      if (confirmation !== DELETE_PHRASE) throw new Error(`請輸入「${DELETE_PHRASE}」`)
      const item = `刪除實習資料：${db.interns.length} 位實習生、${db.records.length} 筆出勤紀錄`
      Object.assign(db, { interns: [], records: [], closures: [] })
      moods.clear()
      messages.clear()
      db.retention = { rosterPublic: false }
      audit(DIRECTOR, item)
    },
  }

  const demo: Demo = {
    network: 'ok',
    sampleImport: SAMPLE_IMPORT,
    goTo: (date = DEMO_DATE) => clock.set(date, DEMO_TIME),
    dropRealtime: () => setConnected(false),
    async remoteCheckIn() {
      const at = now()
      const next = buildRows(db, toDateString(at), toDateString(at), at).find((r) => r.status === 'missing' && listed().includes(r.intern))
      if (!next) return null
      await publicApi.checkIn({ internId: next.intern.id, requestId: crypto.randomUUID() })
      return next.intern.name
    },
    issueActivation() {
      let pin: string
      do pin = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0'); while (validatePin(pin))
      return { code: issueCode(db.directors[0]!.id), pin }
    },
  }

  /** 套用原型工具指定的網路狀況 */
  async function unstable<T>(action: () => Promise<T>): Promise<T> {
    if (demo.network === 'offline') throw new NetworkError()
    const result = await action()
    if (demo.network === 'drop_response') throw new NetworkError()
    return result
  }

  return {
    demo,
    realtime: {
      subscribe(listener) {
        listeners.add(listener)
        listener.onStatus(connected)
        return () => void listeners.delete(listener)
      },
      async reconnect() {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NetworkError()
        setConnected(true)
      },
    },
    public: {
      ...publicApi,
      checkIn(request) {
        return unstable(() => publicApi.checkIn(request))
      },
      sendMood: (id, score) => unstable(() => publicApi.sendMood(id, score)),
      sendMessage: (id, body) => unstable(() => publicApi.sendMessage(id, body)),
    },
    isActivated: () => device !== null,
    async activate(code, pin) {
      const error = validatePin(pin)
      if (error) throw new Error(error)
      const plain = code.toUpperCase().replace(/[^0-9A-Z]/g, '')
      const found = [...activations].find(([, a]) => a.code === plain && a.expiresAt > realClock())
      if (!found) throw new Error('啟用碼不正確或已過期')
      const [directorId] = found
      activations.delete(directorId)
      device = { directorId, pin, failures: 0 }
      findDirector(directorId).devices++
      audit(titleOf(directorId), `啟用${titleOf(directorId)}的手機`)
      return openSession(directorId)
    },
    async signIn(pin) {
      if (!device) throw new DeviceRevokedError()
      if (pin === device.pin) {
        device.failures = 0
        return openSession(device.directorId)
      }
      const left = MAX_FAILURES - ++device.failures
      if (left > 0) throw new Error(`6 碼不正確，還可以試 ${left} 次`)
      const { directorId } = device
      device = null
      findDirector(directorId).devices--
      audit(titleOf(directorId), `${titleOf(directorId)}連續輸錯 6 碼，停用該手機`)
      throw new DeviceRevokedError()
    },
    async signOut(token) {
      sessions.delete(token)
    },
    director(token) {
      return new Proxy(directorMethods, {
        get: (target, name: keyof DirectorApi) => async (...args: unknown[]) => {
          const owner = sessions.get(token)
          if (!owner) throw new SessionError('登入已失效，請重新輸入 6 碼')
          DIRECTOR = titleOf(owner)
          if (name === 'load') return structuredClone({ ...db, pulse: pulseToday(), directors: db.directors.map((d) => ({ ...d, self: d.id === owner })) })
          return (target[name] as (...a: unknown[]) => Promise<unknown>)(...args)
        },
      })
    },
  }
}
