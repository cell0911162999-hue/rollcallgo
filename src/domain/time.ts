import type { DateString, TimeString } from './types'

const TZ = 'Asia/Taipei'

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
})
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const longDateFmt = new Intl.DateTimeFormat('zh-TW', {
  timeZone: TZ, year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
})
const monthDayFmt = new Intl.DateTimeFormat('zh-TW', { timeZone: TZ, month: 'long', day: 'numeric' })
const weekdayFmt = new Intl.DateTimeFormat('zh-TW', { timeZone: TZ, weekday: 'long' })
const shortDateFmt = new Intl.DateTimeFormat('zh-TW', {
  timeZone: TZ, month: 'numeric', day: 'numeric', weekday: 'short',
})

/** 台灣全年 UTC+8，無日光節約時間 */
export function taipeiDate(date: DateString, time: TimeString = '00:00'): Date {
  return new Date(`${date}T${time}:00+08:00`)
}

export const toDateString = (d: Date): DateString => dateFmt.format(d)
export const toTimeString = (d: Date): TimeString => timeFmt.format(d)
export const formatLongDate = (date: DateString) => longDateFmt.format(taipeiDate(date))
/** 例：3月24日 · 星期三 */
export const formatMonthDay = (date: DateString) => `${monthDayFmt.format(taipeiDate(date))} · ${weekdayFmt.format(taipeiDate(date))}`
export const formatShortDate = (date: DateString) => shortDateFmt.format(taipeiDate(date))

/** 例：2027.03.24（三） */
export const formatDotDate = (date: DateString) => `${date.replaceAll('-', '.')}（${'日一二三四五六'[weekday(date)]}）`

export function addDays(date: DateString, days: number): DateString {
  return toDateString(new Date(taipeiDate(date).getTime() + days * 86_400_000))
}

export function weekday(date: DateString): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

/** 以星期一為始的週次，用於判斷兩個日期是否同週 */
export const weekIndex = (date: DateString) => Math.floor((Date.parse(date) / 86_400_000 + 3) / 7)

export function dateRange(from: DateString, to: DateString): DateString[] {
  const out: DateString[] = []
  // 上限避免使用者輸入極端日期時卡住瀏覽器
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}
