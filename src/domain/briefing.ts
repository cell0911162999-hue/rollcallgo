import { countStatus, type AttendanceRow } from './attendance'
import { formatLongDate, toTimeString } from './time'
import type { ContactLog, ContactResult, DateString, DayClosure } from './types'

export const CONTACT_LABEL: Record<ContactResult, string> = {
  waiting: '已聯繫，待回覆',
  no_answer: '未接通',
  replied: '已回覆',
}

export interface Briefing {
  expected: number
  present: number
  missing: number
  leave: number
  absent: number
  /** 每個人都已簽到、請假或確認缺席 */
  settled: boolean
}

export function briefing(rows: AttendanceRow[]): Briefing {
  const missing = countStatus(rows, 'missing')
  return {
    expected: rows.length, present: countStatus(rows, 'present'), missing,
    leave: countStatus(rows, 'leave'), absent: countStatus(rows, 'absent'),
    settled: rows.length > 0 && missing === 0,
  }
}

/** 可直接貼到公務訊息的文字；不含聯絡資料、請假事由與個人備註 */
export function dailySummary({ schoolName, date, rows, contactLogs, note, closure, isTest }: {
  schoolName: string
  date: DateString
  rows: AttendanceRow[]
  contactLogs: ContactLog[]
  note: string
  closure?: DayClosure
  isTest: boolean
}): string {
  const b = briefing(rows)
  const names = (status: AttendanceRow['status'], detail: (r: AttendanceRow) => string = () => '') =>
    rows.filter((r) => r.status === status).map((r) => `${r.intern.className} ${r.intern.name}${detail(r)}`).join('、')
  const contact = (r: AttendanceRow) => {
    const log = contactLogs.findLast((l) => l.internId === r.intern.id && l.date === date)
    return log ? `（${CONTACT_LABEL[log.result]}）` : '（尚未聯繫）'
  }
  return [
    `${isTest ? '【測試資料】' : ''}${schoolName}　雙語實習生出勤摘要`,
    formatLongDate(date),
    `應到 ${b.expected} 人，已簽到 ${b.present} 人，未簽到 ${b.missing} 人，請假 ${b.leave} 人，缺席 ${b.absent} 人。`,
    b.missing && `未簽到：${names('missing', contact)}`,
    b.leave && `請假：${names('leave')}`,
    b.absent && `缺席：${names('absent')}`,
    b.present === b.expected && '全員到齊。',
    note.trim() && `備註：${note.trim()}`,
    closure ? `已於 ${toTimeString(new Date(closure.closedAt))} 結案。` : '尚未結案。',
  ].filter(Boolean).join('\n')
}
