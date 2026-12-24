import { createMockSnapshot } from '../data/mock'
import {
  buildRows, internshipDays, isInternshipDay, isOnRoster, MAX_REASON, STATUS_LABEL, validateSettings, windowState,
} from '../domain/attendance'
import { briefing } from '../domain/briefing'
import { validateDraft } from '../domain/roster'
import { formatShortDate, toDateString } from '../domain/time'
import type { AdjustedStatus, AttendanceRecord, Intern, InternDraft, Snapshot } from '../domain/types'
import { NetworkError, SessionError, type CheckInReceipt, type DirectorApi, type PublicApi, type RealtimeListener, type Server } from './api'
import { RateLimiter } from './rateLimiter'

const DEMO_ACCOUNT = 'demo-admin'

function randomToken(bytes: number): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, '')
}

/** 8 碼憑證編號，排除易混淆字元 */
function receiptCode(): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
  const code = Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => alphabet[n % alphabet.length]).join('')
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/**
 * 瀏覽器內的模擬後端：重新整理即還原，不對外傳輸，也不是安全機制。
 * 邊界刻意與正式版相同：公開端只有四個函式，主任端每次呼叫都檢查權杖。
 */
export function createMockServer(now: () => Date, realClock: () => number = Date.now): Server {
  const db: Snapshot = createMockSnapshot()
  let seq = 0
  let password: string | null = null
  const sessions = new Set<string>()
  const listeners = new Set<RealtimeListener>()
  let connected = true
  const changed = () => { if (connected) listeners.forEach((l) => l.onChange()) }
  const setConnected = (value: boolean) => {
    connected = value
    listeners.forEach((l) => l.onStatus(value))
  }
  const checkIns = new RateLimiter(10, 60_000, realClock)
  const signIns = new RateLimiter(5, 15 * 60_000, realClock)

  function audit(actor: string, summary: string, reason?: string) {
    db.audit.unshift({ id: `audit-${++seq}`, at: now().toISOString(), actor, summary, reason: reason || undefined })
  }

  const isPublic = (i: Intern) => i.publicConsent && isOnRoster(i, toDateString(now()))

  const toReceipt = (r: AttendanceRecord): CheckInReceipt => ({
    code: r.receiptCode!, checkedInAt: r.checkInAt!,
  })

  const publicApi: PublicApi = {
    async getInfo() {
      const { schoolName, opensAt, closesAt } = db.settings
      return {
        schoolName, opensAt, closesAt,
        isInternshipDay: isInternshipDay(toDateString(now()), db.settings), days: internshipDays(db.settings),
      }
    },
    async listClasses() {
      return [...new Set(db.interns.filter(isPublic).map((i) => i.className))].sort()
    },
    async listInterns(className) {
      const list = db.interns.filter((i) => isPublic(i) && i.className === className)
      return list
        .map((i) => ({
          id: i.id,
          label: list.filter((x) => x.name === i.name).length > 1 ? `${i.name}（${i.code}）` : i.name,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-TW'))
    },
    async checkIn({ internId, requestId }) {
      if (checkIns.waitMinutes('device')) throw new Error('操作太頻繁，請一分鐘後再試')
      checkIns.hit('device')

      const at = now()
      const date = toDateString(at)
      const intern = db.interns.find((i) => i.id === internId)
      if (!intern || !isPublic(intern)) throw new Error('找不到這位實習生，請重新選擇或洽人事主任')
      if (!requestId) throw new Error('簽到資料格式不正確')

      const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
      const previous = db.records[index]
      // 模擬時間往回調時，會留下「未來」的模擬紀錄，視為不存在
      const existing = previous && (!previous.checkInAt || new Date(previous.checkInAt) <= at) ? previous : undefined
      // 同一請求重送：回傳原結果，即使簽到時段已過
      if (existing?.requestId === requestId) return toReceipt(existing)

      const state = windowState(at, db.settings)
      if (state === 'not_internship_day') throw new Error('今天不是實習日')
      if (state === 'before') throw new Error(`${db.settings.opensAt} 才開放簽到`)
      if (state === 'closed') throw new Error('今日簽到已截止，請洽人事主任')

      // 訊息不透露既有紀錄是簽到、請假或缺席
      if (existing) throw new Error('今日已有出勤紀錄，不需重複簽到。如有疑問請洽人事主任')
      if (previous) db.records.splice(index, 1)

      const record: AttendanceRecord = {
        id: `${internId}-${date}`, internId, date, status: 'present', checkInAt: at.toISOString(), requestId, receiptCode: receiptCode(),
      }
      db.records.push(record)
      audit('免登入簽到', `${intern.name} 簽到`)
      changed()
      return toReceipt(record)
    },
  }

  function applyStatus(internId: string, date: string, status: AdjustedStatus, text: string) {
    const reason = text.trim()
    if (!reason) throw new Error('請填寫原因')
    if (reason.length > MAX_REASON) throw new Error(`原因請控制在 ${MAX_REASON} 字以內`)
    const intern = db.interns.find((i) => i.id === internId)
    if (!intern || !isOnRoster(intern, date)) throw new Error('這位實習生當天不在點名名冊中')
    if (!isInternshipDay(date, db.settings)) throw new Error('這天不是實習日')
    if (date > toDateString(now()) && status !== 'leave') throw new Error('未來日期只能登記請假')
    const closure = db.closures.findIndex((c) => c.date === date)
    if (closure >= 0) {
      db.closures.splice(closure, 1)
      audit('人事主任', `${formatShortDate(date)} 結案後修正出勤，重新開啟`)
    }
    const before = buildRows(db, date, date, now()).find((r) => r.intern.id === internId)?.status
    const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
    const record = db.records[index]
    if (status === 'missing') {
      if (record) db.records.splice(index, 1)
    } else if (record) Object.assign(record, { status, note: reason })
    else db.records.push({ id: `${internId}-${date}`, internId, date, status, note: reason })
    audit('人事主任', `${intern.name} ${formatShortDate(date)} ${before ? `${STATUS_LABEL[before]}改為` : '登記為'}${STATUS_LABEL[status]}`, reason)
  }

  function upsert(draft: InternDraft, id?: string) {
    const errors = validateDraft(draft)
    if (errors.length) throw new Error(errors.join('；'))
    const sameCode = db.interns.find((i) => i.code.toUpperCase() === draft.code.toUpperCase())
    if (sameCode && sameCode.id !== id) throw new Error(`實習編號 ${draft.code} 已存在`)
    const given = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined))
    const target = db.interns.find((i) => i.id === id)
    if (target) Object.assign(target, given)
    else {
      db.interns.push({
        university: '', publicConsent: false, ...draft, ...given, id: crypto.randomUUID(), rosterSince: toDateString(now()),
      } as Intern)
    }
    audit('人事主任', `${target ? '更新' : '新增'}名冊：${draft.className} 班 ${draft.name}`)
  }

  const directorMethods: DirectorApi = {
    async load() {
      return structuredClone(db)
    },
    async setAttendance(internId, date, status, reason) {
      applyStatus(internId, date, status, reason)
    },
    async saveIntern(draft, id) {
      upsert(draft, id)
    },
    async importInterns(drafts) {
      for (const draft of drafts) {
        upsert(draft, db.interns.find((i) => i.code.toUpperCase() === draft.code.toUpperCase())?.id)
      }
    },
    async setInternActive(id, active) {
      const intern = db.interns.find((i) => i.id === id)
      if (!intern) throw new Error('找不到這位實習生')
      if (active) delete intern.inactiveSince
      else intern.inactiveSince = toDateString(now())
      audit('人事主任', `${active ? '恢復' : '停止'}${intern.name}的點名`)
    },
    async saveSettings(settings) {
      const errors = validateSettings(settings)
      if (errors.length) throw new Error(errors.join('；'))
      db.settings = structuredClone(settings)
      audit('人事主任', '更新設定')
    },
    async logContact(internId, result, note) {
      const at = now()
      const text = note.trim()
      if (text.length > MAX_REASON) throw new Error(`備註請控制在 ${MAX_REASON} 字以內`)
      db.contactLogs.push({ internId, date: toDateString(at), at: at.toISOString(), result, note: text || undefined })
    },
    async saveNote(internId, date, value) {
      const intern = db.interns.find((i) => i.id === internId)
      if (!intern) throw new Error('找不到這位實習生')
      const text = value.trim()
      if (text.length > MAX_REASON) throw new Error(`備註請控制在 ${MAX_REASON} 字以內`)
      db.notes = db.notes.filter((n) => !(n.internId === internId && n.date === date))
      if (text) db.notes.push({ internId, date, text })
      audit('人事主任', `${intern.name} ${formatShortDate(date)} ${text ? '更新' : '刪除'}行政備註`)
    },
    async closeDay(note, acknowledgeUnresolved) {
      const at = now()
      const date = toDateString(at)
      if (db.closures.some((c) => c.date === date)) throw new Error('今日已結案')
      const day = briefing(buildRows(db, date, date, at))
      if (!day.expected) throw new Error('今天沒有需要點名的實習生')
      if (!day.settled && windowState(at, db.settings) !== 'closed') throw new Error(`${db.settings.closesAt} 簽到截止後才能結案`)
      if (day.missing && !acknowledgeUnresolved) throw new Error('請先確認仍有人未簽到')
      const text = note.trim()
      if (day.missing && !text) throw new Error('仍有人未簽到，請填寫備註說明')
      if (text.length > MAX_REASON) throw new Error(`備註請控制在 ${MAX_REASON} 字以內`)
      db.closures.push({ date, closedAt: at.toISOString(), note: text || undefined, unresolved: day.missing })
      audit('人事主任', `${formatShortDate(date)} 結案${day.missing ? `，${day.missing} 人未簽到` : ''}`, text)
    },
  }

  const demo: Server['demo'] = {
    network: 'ok',
    dropRealtime: () => setConnected(false),
    async remoteCheckIn() {
      const at = now()
      const next = buildRows(db, toDateString(at), toDateString(at), at).find((r) => r.status === 'missing' && isPublic(r.intern))
      if (!next || windowState(at, db.settings) !== 'open') return null
      await publicApi.checkIn({ internId: next.intern.id, requestId: crypto.randomUUID() })
      return next.intern.name
    },
    async issueCredentials() {
      password = randomToken(12)
      sessions.clear()
      signIns.reset(DEMO_ACCOUNT)
      return { account: DEMO_ACCOUNT, password }
    },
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
      async checkIn(request) {
        if (demo.network === 'offline') throw new NetworkError()
        const result = await publicApi.checkIn(request)
        if (demo.network === 'drop_response') throw new NetworkError()
        return result
      },
    },
    async signIn(account, attempt) {
      const key = account.trim().toLowerCase()
      const wait = signIns.waitMinutes(key)
      if (wait) throw new Error(`嘗試次數過多，請 ${wait} 分鐘後再試`)
      if (!password || key !== DEMO_ACCOUNT || attempt !== password) {
        signIns.hit(key)
        throw new Error('帳號或密碼不正確')
      }
      signIns.reset(key)
      const token = randomToken(32)
      sessions.add(token)
      return token
    },
    async signOut(token) {
      sessions.delete(token)
    },
    director(token) {
      return new Proxy(directorMethods, {
        get: (target, name: keyof DirectorApi) => async (...args: unknown[]) => {
          if (!sessions.has(token)) throw new SessionError('登入已失效，請重新登入')
          return (target[name] as (...a: unknown[]) => Promise<unknown>)(...args)
        },
      })
    },
  }
}
