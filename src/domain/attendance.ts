import { dateRange, taipeiDate, toDateString, weekday } from './time'
import type {
  AttendanceRecord, AttendanceStatus, DateString, Intern, Settings, Snapshot,
} from './types'

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: '已簽到',
  missing: '未簽到',
  leave: '請假',
  absent: '缺席',
}

export const STATUSES: AttendanceStatus[] = ['present', 'missing', 'leave', 'absent']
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
  missing: number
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

export type WindowState = 'not_internship_day' | 'before' | 'open' | 'closed'

export function windowState(now: Date, s: Settings): WindowState {
  const date = toDateString(now)
  if (!isInternshipDay(date, s)) return 'not_internship_day'
  if (now < taipeiDate(date, s.opensAt)) return 'before'
  return now <= taipeiDate(date, s.closesAt) ? 'open' : 'closed'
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
        return [{ date, intern, record, status: record?.status ?? 'missing' }]
      }),
    )
}

export const countStatus = (rows: AttendanceRow[], status: AttendanceStatus) =>
  rows.filter((r) => r.status === status).length

/** 依班級分組；未簽到人數多的班級最前。班內未簽到者在前，其餘依編號排列 */
export function groupByClass(rows: AttendanceRow[]): ClassGroup[] {
  const map = new Map<string, AttendanceRow[]>()
  for (const row of rows) map.set(row.intern.className, [...(map.get(row.intern.className) ?? []), row])
  return [...map]
    .map(([className, list]) => ({
      className,
      rows: list.toSorted((a, b) =>
        Number(b.status === 'missing') - Number(a.status === 'missing') ||
        a.intern.code.localeCompare(b.intern.code, 'en', { numeric: true })),
      missing: countStatus(list, 'missing'),
    }))
    .sort((a, b) => b.missing - a.missing || a.className.localeCompare(b.className, 'en', { numeric: true }))
}

export type ClassState = 'incomplete' | 'all_present' | 'complete'

/** 有人請假或缺席但已無人未簽到時為 complete，不稱為全員到齊 */
export function classState(rows: AttendanceRow[]): ClassState {
  if (rows.some((r) => r.status === 'missing')) return 'incomplete'
  return rows.every((r) => r.status === 'present') ? 'all_present' : 'complete'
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
      counts: { present: 0, missing: 0, leave: 0, absent: 0 },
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
  if (!s.opensAt || !s.closesAt) errors.push('請填寫開放簽到與簽到截止時間')
  else if (s.opensAt >= s.closesAt) errors.push('簽到截止時間須晚於開放簽到時間')
  if (s.holidays.some((d) => s.makeupDays.includes(d))) errors.push('同一天不可同時為停課日與補課日')
  return errors
}
