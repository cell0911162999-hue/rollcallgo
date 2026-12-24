import { dateRange, toDateString, weekday } from './time'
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

/** 修改原因只能從這裡選，不提供自由填寫，避免寫入病名等敏感資訊。須與資料庫的清單一致 */
export const REASONS: Record<AttendanceStatus, string[]> = {
  present: ['現場確認已到校', '手機或網路問題', '其他行政原因'],
  leave: ['已完成請假手續', '已通知請假', '其他行政原因'],
  absent: ['確認未到校', '無法確認到校', '其他行政原因'],
  missing: ['登記錯誤', '其他行政原因'],
}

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

export function isActive(intern: Intern, date: DateString): boolean {
  return intern.activeFrom <= date && (!intern.inactiveSince || date < intern.inactiveSince)
}

/** 整個實習期間的實習日，含區間外的補課日 */
export function internshipDays(s: Settings): DateString[] {
  return [...new Set([...dateRange(s.startDate, s.endDate), ...s.makeupDays])].filter((d) => isInternshipDay(d, s)).sort()
}

/** 最後一個實習日已過 */
export function hasEnded(date: DateString, days: DateString[]): boolean {
  const last = days.at(-1)
  return !!last && date > last
}

/** 產生指定區間的出勤列，未來的日期與非實習日不列入 */
export function buildRows(
  data: Pick<Snapshot, 'interns' | 'records' | 'settings'>, from: DateString, to: DateString, now: Date,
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
        if (!record && !isActive(intern, date)) return []
        return [{ date, intern, record, status: record?.status ?? 'missing' }]
      }),
    )
}

export const countStatus = (rows: AttendanceRow[], status: AttendanceStatus) =>
  rows.filter((r) => r.status === status).length

/** 依班級分組；未簽到人數多的班級最前。班內未簽到者在前，其餘依姓名排列 */
export function groupByClass(rows: AttendanceRow[]): ClassGroup[] {
  const map = new Map<string, AttendanceRow[]>()
  for (const row of rows) map.set(row.intern.className, [...(map.get(row.intern.className) ?? []), row])
  return [...map]
    .map(([className, list]) => ({
      className,
      rows: list.toSorted((a, b) =>
        Number(b.status === 'missing') - Number(a.status === 'missing') ||
        a.intern.name.localeCompare(b.intern.name, 'zh-TW')),
      missing: countStatus(list, 'missing'),
    }))
    .sort((a, b) => b.missing - a.missing || a.className.localeCompare(b.className, 'en', { numeric: true }))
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
  if (s.holidays.some((d) => s.makeupDays.includes(d))) errors.push('同一天不可同時為停課日與補課日')
  return errors
}
