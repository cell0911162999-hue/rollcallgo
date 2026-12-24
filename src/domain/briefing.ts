import { countStatus, STATUS_LABEL, type AttendanceRow } from './attendance'
import { formatLongDate, toTimeString } from './time'
import type { DateString, DayClosure } from './types'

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

/** 可直接貼到公務訊息的文字，只含班級、姓名與狀態 */
export function dailySummary({ schoolName, date, rows, closure, isTest }: {
  schoolName: string
  date: DateString
  rows: AttendanceRow[]
  closure?: DayClosure
  isTest: boolean
}): string {
  const b = briefing(rows)
  const list = (['missing', 'leave', 'absent'] as const).map((status) => {
    const names = rows.filter((r) => r.status === status).map((r) => `${r.intern.className} ${r.intern.name}`)
    return names.length > 0 && `${STATUS_LABEL[status]}：${names.join('、')}`
  })
  return [
    `${isTest ? '【測試資料】' : ''}${schoolName}　雙語實習生出勤摘要`,
    formatLongDate(date),
    `應到 ${b.expected} 人，已簽到 ${b.present} 人，未簽到 ${b.missing} 人，請假 ${b.leave} 人，缺席 ${b.absent} 人。`,
    ...list,
    b.present === b.expected && '全員到齊。',
    closure ? `已於 ${toTimeString(new Date(closure.closedAt))} 結案。` : '尚未結案。',
  ].filter(Boolean).join('\n')
}
