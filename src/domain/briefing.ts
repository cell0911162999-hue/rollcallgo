import { countStatus, type AttendanceRow } from './attendance'
import { formatLongDate, toTimeString } from './time'
import { VERDICT_LABEL } from './geofence'
import type { ContactLog, ContactResult, DateString, DayClosure } from './types'

export const CONTACT_LABEL: Record<ContactResult, string> = {
  waiting: '已聯繫，待回覆',
  no_answer: '未接通',
  replied: '已回覆',
}

export interface Briefing {
  expected: number
  /** 準時加遲到；定位待確認者不計入，避免高估 */
  arrived: number
  present: number
  late: number
  missing: number
  pending: number
  leave: number
  review: number
  /** 需要主任處理：未簽到與定位異常 */
  issues: AttendanceRow[]
  settled: boolean
}

export function briefing(rows: AttendanceRow[]): Briefing {
  const n = (s: Parameters<typeof countStatus>[1]) => countStatus(rows, s)
  const issues = rows
    .filter((r) => r.status === 'missing' || r.status === 'gps_issue')
    .sort((a, b) => (a.status === b.status ? a.intern.code.localeCompare(b.intern.code) : a.status === 'missing' ? -1 : 1))
  return {
    expected: rows.length, arrived: n('present') + n('late'), present: n('present'), late: n('late'),
    missing: n('missing'), pending: n('pending'), leave: n('leave'), review: n('gps_issue'),
    issues, settled: rows.length > 0 && !issues.length && !n('pending'),
  }
}

const names = (rows: AttendanceRow[], detail?: (r: AttendanceRow) => string) =>
  rows.map((r) => `${r.intern.className} ${r.intern.name}${detail ? detail(r) : ''}`).join('、')

/** 可直接貼到公務訊息的文字；不含聯絡資料與請假事由 */
export function dailySummary(input: {
  schoolName: string
  date: DateString
  rows: AttendanceRow[]
  contactLogs: ContactLog[]
  note: string
  closure?: DayClosure
  isTest: boolean
}): string {
  const { rows } = input
  const b = briefing(rows)
  const of = (s: AttendanceRow['status']) => rows.filter((r) => r.status === s)
  const time = (r: AttendanceRow) => (r.record?.checkInAt ? `（${toTimeString(new Date(r.record.checkInAt))}）` : '')
  const contact = (r: AttendanceRow) => {
    const log = input.contactLogs.findLast((l) => l.internId === r.intern.id && l.date === input.date)
    return log ? `（${CONTACT_LABEL[log.result]}）` : '（尚未聯繫）'
  }
  return [
    `${input.isTest ? '【測試資料】' : ''}${input.schoolName}　雙語實習生出勤摘要`,
    formatLongDate(input.date),
    `應到 ${b.expected} 人，實到 ${b.arrived} 人（準時 ${b.present}、遲到 ${b.late}），請假 ${b.leave} 人，未簽到 ${b.missing} 人，定位待確認 ${b.review} 人${b.pending ? `，待簽到 ${b.pending} 人` : ''}。`,
    b.missing && `未簽到：${names(of('missing'), contact)}`,
    b.review && `定位待確認：${names(of('gps_issue'), (r) => (r.record?.verdict ? `（${VERDICT_LABEL[r.record.verdict]}）` : ''))}`,
    b.late && `遲到：${names(of('late'), time)}`,
    b.leave && `請假：${names(of('leave'))}`,
    b.settled && (b.leave ? '其餘人員均已到齊。' : '全員到齊。'),
    input.note.trim() && `備註：${input.note.trim()}`,
    input.closure ? `已於 ${toTimeString(new Date(input.closure.closedAt))} 結案。` : '尚未結案。',
  ].filter(Boolean).join('\n')
}

