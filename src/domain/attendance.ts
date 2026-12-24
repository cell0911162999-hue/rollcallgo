import { validateGeofence } from './geofence'
import { dateRange, taipeiDate, toDateString, weekday } from './time'
import type {
  AdjustedStatus, AttendanceRecord, AttendanceStatus, DateString, Intern, RecordedStatus, Settings, Snapshot,
} from './types'

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  missing: '未簽到',
  gps_issue: '定位異常',
  late: '遲到',
  pending: '待簽到',
  leave: '請假',
  present: '準時',
}

/** 處理優先順序，數字越小越優先 */
export const STATUS_PRIORITY: AttendanceStatus[] = [
  'missing', 'gps_issue', 'late', 'pending', 'leave', 'present',
]

export const ADJUSTABLE: AdjustedStatus[] = ['present', 'late', 'leave', 'missing']
export const MAX_REASON = 200

export interface AttendanceRow {
  date: DateString
  intern: Intern
  status: AttendanceStatus
  record?: AttendanceRecord
}

export interface ClassGroup {
  className: string
  rows: AttendanceRow[]
  needsAction: boolean
}

export function isInternshipDay(date: DateString, s: Settings): boolean {
  if (s.makeupDays.includes(date)) return true
  if (date < s.startDate || date > s.endDate) return false
  const day = weekday(date)
  return day !== 0 && day !== 6 && !s.holidays.includes(date)
}

export function isOnRoster(intern: Intern, date: DateString): boolean {
  return intern.rosterSince <= date && (!intern.inactiveSince || date < intern.inactiveSince)
}

/** 整個實習期間的實習日，含區間外的補課日 */
export function internshipDays(s: Settings): DateString[] {
  return [...new Set([...dateRange(s.startDate, s.endDate), ...s.makeupDays])].filter((d) => isInternshipDay(d, s)).sort()
}

export type WindowState = 'not_internship_day' | 'before' | 'on_time' | 'late' | 'closed'

export function windowState(now: Date, s: Settings): WindowState {
  const date = toDateString(now)
  if (!isInternshipDay(date, s)) return 'not_internship_day'
  if (now < taipeiDate(date, s.opensAt)) return 'before'
  if (now <= taipeiDate(date, s.onTimeUntil)) return 'on_time'
  if (now <= taipeiDate(date, s.closesAt)) return 'late'
  return 'closed'
}

export function checkInStatus(state: WindowState, gpsOk: boolean): RecordedStatus {
  if (!gpsOk) return 'gps_issue'
  return state === 'late' ? 'late' : 'present'
}

export function resolveStatus(
  record: AttendanceRecord | undefined, date: DateString, now: Date, s: Settings,
): AttendanceStatus {
  if (record) return record.status
  return now > taipeiDate(date, s.onTimeUntil) ? 'missing' : 'pending'
}

/** 產生指定區間的出勤列，未來的日期與非實習日不列入 */
export function buildRows(
  data: Snapshot, from: DateString, to: DateString, now: Date,
): AttendanceRow[] {
  const today = toDateString(now)
  const byKey = new Map(
    data.records
      .filter((r) => !r.checkInAt || new Date(r.checkInAt) <= now)
      .map((r) => [`${r.internId}|${r.date}`, r]),
  )
  return dateRange(from, to < today ? to : today)
    .filter((d) => isInternshipDay(d, data.settings))
    .flatMap((date) =>
      data.interns.flatMap((intern) => {
        const record = byKey.get(`${intern.id}|${date}`)
        if (!record && !isOnRoster(intern, date)) return []
        return [{ date, intern, record, status: resolveStatus(record, date, now, data.settings) }]
      }),
    )
}

export const countStatus = (rows: AttendanceRow[], status: AttendanceStatus) =>
  rows.filter((r) => r.status === status).length

/** 依班級分組；尚未到齊的班級最前（未簽到、待簽到），其次定位異常、遲到，最後依班級名稱 */
export function groupByClass(rows: AttendanceRow[]): ClassGroup[] {
  const map = new Map<string, AttendanceRow[]>()
  for (const row of rows) {
    const list = map.get(row.intern.className) ?? []
    list.push(row)
    map.set(row.intern.className, list)
  }
  return [...map]
    .map(([className, list]) => ({
      className,
      rows: list.toSorted(
        (a, b) =>
          STATUS_PRIORITY.indexOf(a.status) - STATUS_PRIORITY.indexOf(b.status) ||
          a.intern.code.localeCompare(b.intern.code),
      ),
      needsAction: list.some((r) => r.status === 'missing' || r.status === 'gps_issue'),
    }))
    .sort((a, b) => {
      for (const status of ['missing', 'pending', 'gps_issue', 'late'] as const) {
        const diff = countStatus(b.rows, status) - countStatus(a.rows, status)
        if (diff) return diff
      }
      return a.className.localeCompare(b.className, 'zh-TW', { numeric: true })
    })
}

export interface InternSummary {
  intern: Intern
  days: number
  counts: Record<AttendanceStatus, number>
}

export function summarize(rows: AttendanceRow[]): InternSummary[] {
  const map = new Map<string, InternSummary>()
  for (const { intern, status } of rows) {
    const item = map.get(intern.id) ?? {
      intern, days: 0,
      counts: { missing: 0, gps_issue: 0, late: 0, pending: 0, leave: 0, present: 0 },
    }
    item.days += 1
    item.counts[status] += 1
    map.set(intern.id, item)
  }
  return [...map.values()]
}

export function validateSettings(s: Settings): string[] {
  const errors: string[] = []
  if (!s.schoolName.trim()) errors.push('請填寫學校名稱')
  if (!s.startDate || !s.endDate) errors.push('請填寫實習開始與結束日期')
  else if (s.startDate > s.endDate) errors.push('結束日期不可早於開始日期')
  if (!s.opensAt || !s.onTimeUntil || !s.closesAt) errors.push('請填寫完整的簽到時段')
  else if (!(s.opensAt < s.onTimeUntil && s.onTimeUntil < s.closesAt)) {
    errors.push('時段須依序為：開放簽到、準時截止、停止簽到')
  }
  if (s.holidays.some((d) => s.makeupDays.includes(d))) errors.push('同一天不可同時為停課日與補課日')
  return [...errors, ...validateGeofence(s)]
}
