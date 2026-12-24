import { createMockSnapshot } from '../data/mock'
import { checkInStatus, evaluateGps, isOnRoster, validateSettings, windowState } from '../domain/attendance'
import { validateDraft } from '../domain/roster'
import { toDateString } from '../domain/time'
import type { Intern, InternDraft, Snapshot } from '../domain/types'
import type { Repository } from './repository'

/**
 * 記憶體版資料來源：重新整理即還原，不寫入瀏覽器儲存空間，也不對外傳輸。
 * 僅供測試模式使用；正式模式在 Phase 1 沒有任何資料來源。
 */
export function createMockRepository(now: () => Date): Repository {
  const db: Snapshot = createMockSnapshot()
  let seq = 0

  function upsert(draft: InternDraft, id?: string) {
    const errors = validateDraft(draft)
    if (errors.length) throw new Error(errors.join('；'))
    const sameCode = db.interns.find((i) => i.code.toUpperCase() === draft.code.toUpperCase())
    if (sameCode && sameCode.id !== id) throw new Error(`實習編號 ${draft.code} 已存在`)
    const target = db.interns.find((i) => i.id === id)
    if (target) Object.assign(target, draft)
    else db.interns.push({ ...draft, id: `mock-new-${++seq}`, rosterSince: toDateString(now()) })
  }

  return {
    async load(session) {
      const copy = structuredClone(db)
      if (session.role === 'director') return copy
      // 模擬 RLS：實習生只能取得自己的資料，且不含聯絡欄位
      return {
        settings: copy.settings,
        contactLogs: [],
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
      return structuredClone(record)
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
    },

    async saveSettings(settings) {
      const errors = validateSettings(settings)
      if (errors.length) throw new Error(errors.join('；'))
      db.settings = structuredClone(settings)
    },

    async logContact(internId) {
      const at = now()
      db.contactLogs.push({ internId, date: toDateString(at), at: at.toISOString() })
    },
  }
}
