import { createMockSnapshot } from '../data/mock'
import {
  buildRows, checkInStatus, evaluateGps, isInternshipDay, isOnRoster, MAX_REASON, STATUS_LABEL, validateSettings, windowState,
} from '../domain/attendance'
import { validateDraft } from '../domain/roster'
import { formatShortDate, toDateString } from '../domain/time'
import type { AdjustedStatus, Intern, InternDraft, Snapshot } from '../domain/types'
import type { Repository } from './repository'

/**
 * 記憶體版資料來源：重新整理即還原，不寫入瀏覽器儲存空間，也不對外傳輸。
 * 僅供測試模式使用；正式模式在 Phase 1 沒有任何資料來源。
 */
export function createMockRepository(now: () => Date): Repository {
  const db: Snapshot = createMockSnapshot()
  let seq = 0

  function audit(actor: string, summary: string, reason?: string) {
    db.audit.unshift({ id: `audit-${++seq}`, at: now().toISOString(), actor, summary, reason: reason || undefined })
  }

  function requireReason(text: string, message: string) {
    const reason = text.trim()
    if (!reason) throw new Error(message)
    if (reason.length > MAX_REASON) throw new Error(`原因請控制在 ${MAX_REASON} 字以內`)
    return reason
  }

  function requireRosterDay(internId: string, date: string): Intern {
    const intern = db.interns.find((i) => i.id === internId)
    if (!intern || !isOnRoster(intern, date)) throw new Error('這位實習生當天不在點名名冊中')
    if (!isInternshipDay(date, db.settings)) throw new Error('這天不是實習日')
    return intern
  }

  function applyStatus(internId: string, date: string, status: AdjustedStatus, text: string) {
    const reason = requireReason(text, '請填寫原因')
    const intern = requireRosterDay(internId, date)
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
    const target = db.interns.find((i) => i.id === id)
    if (target) Object.assign(target, draft)
    else db.interns.push({ ...draft, id: `mock-new-${++seq}`, rosterSince: toDateString(now()) })
    audit('人事主任', `${target ? '更新' : '新增'}名冊：${draft.className} 班 ${draft.name}`)
  }

  return {
    async load(session) {
      const copy = structuredClone(db)
      if (session.role === 'director') return copy
      // 模擬 RLS：實習生只能取得自己的資料，且不含聯絡欄位
      return {
        settings: copy.settings,
        contactLogs: [],
        audit: [],
        corrections: copy.corrections.filter((c) => c.internId === session.internId),
        records: copy.records.filter((r) => r.internId === session.internId),
        interns: copy.interns
          .filter((i) => i.id === session.internId)
          .map(({ phone: _p, email: _e, ...rest }): Intern => rest),
      }
    },

    async checkIn(internId, gps) {
      const at = now()
      const date = toDateString(at)
      const intern = db.interns.find((i) => i.id === internId)
      if (!intern || !isOnRoster(intern, date)) throw new Error('你目前不在點名名冊中，請洽人事主任')
      const state = windowState(at, db.settings)
      if (state === 'not_internship_day') throw new Error('今天不是實習日')
      if (state === 'before') throw new Error(`${db.settings.opensAt} 才開放簽到`)
      if (state === 'closed') throw new Error('今日簽到已截止，請洽人事主任')

      const index = db.records.findIndex((r) => r.internId === internId && r.date === date)
      const previous = db.records[index]
      if (previous && (!previous.checkInAt || new Date(previous.checkInAt) <= at)) {
        throw new Error(previous.status === 'leave' ? '今日已登記請假' : '今日已完成簽到')
      }
      // 模擬時間往回調時，會留下「未來」的模擬紀錄，直接取代
      if (previous) db.records.splice(index, 1)

      const { ok, reason } = evaluateGps(gps, db.settings)
      const record = {
        id: `${internId}-${date}`, internId, date,
        status: checkInStatus(state, ok),
        checkInAt: at.toISOString(),
        gps: gps.kind === 'reading' ? gps.reading : undefined,
        note: ok ? undefined : reason,
      }
      db.records.push(record)
      audit(intern.name, `${intern.name} 簽到，記為${STATUS_LABEL[record.status]}`, record.note)
      return structuredClone(record)
    },

    async setAttendance(internId, date, status, reason) {
      applyStatus(internId, date, status, reason)
    },

    async submitCorrection(internId, date, requestedStatus, text) {
      const reason = requireReason(text, '請填寫原因')
      const intern = requireRosterDay(internId, date)
      if (date > toDateString(now())) throw new Error('不可申請更正未來的日期')
      if (db.corrections.some((c) => c.internId === internId && c.date === date && c.state === 'pending')) {
        throw new Error('這一天已有待審核的申請')
      }
      db.corrections.push({
        id: `correction-${++seq}`, internId, date, requestedStatus, reason, state: 'pending', createdAt: now().toISOString(),
      })
      audit(intern.name, `${intern.name} 申請將 ${formatShortDate(date)} 更正為${STATUS_LABEL[requestedStatus]}`, reason)
    },

    async reviewCorrection(id, approve, text) {
      const request = db.corrections.find((c) => c.id === id)
      if (!request) throw new Error('找不到這件申請')
      if (request.state !== 'pending') throw new Error('這件申請已經審核過')
      const note = approve ? text.trim() : requireReason(text, '退回時請填寫原因')
      if (approve) applyStatus(request.internId, request.date, request.requestedStatus, `更正申請：${request.reason}`.slice(0, MAX_REASON))
      else {
        const name = db.interns.find((i) => i.id === request.internId)?.name
        audit('人事主任', `退回${name} ${formatShortDate(request.date)} 的更正申請`, note)
      }
      Object.assign(request, { state: approve ? 'approved' : 'rejected', reviewNote: note || undefined })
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
}
