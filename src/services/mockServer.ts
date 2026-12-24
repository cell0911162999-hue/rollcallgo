import { createMockSnapshot } from '../data/mock'
import {
  buildRows, checkInStatus, evaluateLocation, isInternshipDay, isOnRoster, MAX_REASON, STATUS_LABEL, validateSettings, windowState,
} from '../domain/attendance'
import { validateDraft } from '../domain/roster'
import { formatShortDate, toDateString, toTimeString } from '../domain/time'
import type { AdjustedStatus, AttendanceRecord, Intern, InternDraft, Snapshot } from '../domain/types'
import { SessionError, type CheckInReceipt, type DirectorApi, type PublicApi, type Server } from './api'
import { RateLimiter } from './rateLimiter'

const DEMO_ACCOUNT = 'demo-admin'

function randomToken(bytes: number): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/[+/=]/g, '')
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
  const checkIns = new RateLimiter(10, 60_000, realClock)
  const signIns = new RateLimiter(5, 15 * 60_000, realClock)

  function audit(actor: string, summary: string, reason?: string) {
    db.audit.unshift({ id: `audit-${++seq}`, at: now().toISOString(), actor, summary, reason: reason || undefined })
  }

  const isPublic = (i: Intern) => i.publicConsent && isOnRoster(i, toDateString(now()))

  const publicApi: PublicApi = {
    async getInfo() {
      const { schoolName, opensAt, onTimeUntil, closesAt } = db.settings
      return { schoolName, opensAt, onTimeUntil, closesAt, isInternshipDay: isInternshipDay(toDateString(now()), db.settings) }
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
    async checkIn(internId, location) {
      if (checkIns.waitMinutes('device')) throw new Error('操作太頻繁，請一分鐘後再試')
      checkIns.hit('device')

      const at = now()
      const date = toDateString(at)
      const intern = db.interns.find((i) => i.id === internId)
      if (!intern || !isPublic(intern)) throw new Error('找不到這位實習生，請重新選擇或洽人事主任')
      if (location) {
        const { latitude: lat, longitude: lng, accuracyM } = location
        if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && accuracyM >= 0 && accuracyM < 1e6)) throw new Error('定位資料格式不正確')
      }
      const state = windowState(at, db.settings)
      if (state === 'not_internship_day') throw new Error('今天不是實習日')
      if (state === 'before') throw new Error(`${db.settings.opensAt} 才開放簽到`)
      if (state === 'closed') throw new Error('今日簽到已截止，請洽人事主任')

      const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
      const previous = db.records[index]
      const { ok, reason, gps } = evaluateLocation(location, db.settings)
      // 模擬時間往回調時，會留下「未來」的模擬紀錄，視為不存在
      const existing = previous && (!previous.checkInAt || new Date(previous.checkInAt) <= at) ? previous : undefined
      // 定位異常可由一次定位正常的簽到取代；其餘一律拒絕，且訊息不透露既有狀態
      if (existing && !(existing.status === 'gps_issue' && ok)) {
        throw new Error('今日已有出勤紀錄，不需重複簽到。若先前定位異常，請在校內重新簽到，或洽人事主任')
      }
      if (previous) db.records.splice(index, 1)

      const status = checkInStatus(state, ok) as CheckInReceipt['status']
      const record: AttendanceRecord = {
        id: `${internId}-${date}`, internId, date, status, checkInAt: at.toISOString(), gps, note: ok ? undefined : reason,
      }
      db.records.push(record)
      audit(
        '免登入簽到',
        `${intern.name} ${existing ? '重新簽到，定位異常改為' : '簽到，記為'}${STATUS_LABEL[status]}`,
        existing ? `取代 ${toTimeString(new Date(existing.checkInAt!))} 的紀錄（${existing.note}）` : record.note,
      )
      return { status, checkedInAt: at.toISOString() }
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
    async logContact(internId) {
      const at = now()
      db.contactLogs.push({ internId, date: toDateString(at), at: at.toISOString() })
    },
  }

  return {
    public: publicApi,
    async issueDemoCredentials() {
      password = randomToken(12)
      sessions.clear()
      signIns.reset(DEMO_ACCOUNT)
      return { account: DEMO_ACCOUNT, password }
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
