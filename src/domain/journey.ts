import type { DateString } from './types'

/**
 * 遊戲化規則。只使用公開的實習行事曆與這台裝置上的紀念日期，
 * 不讀取正式出勤紀錄。沒有連續天數、排名或期限，請假不影響任何徽章。
 */
export interface JourneyState {
  /** 已到達的實習日數（含今天） */
  day: number
  total: number
  /** 這台裝置留下的紀念日期數 */
  keepsakes: number
  finished: boolean
}

export type BadgeId = 'first_step' | 'week_one' | 'commitment' | 'growing_teacher' | 'together' | 'mission_complete'

export const BADGES: { id: BadgeId; name: string; zh: string; rule: string; earned(s: JourneyState): boolean }[] = [
  { id: 'first_step', name: 'First Step', zh: '踏出第一步', rule: '在這台裝置完成第一次簽到', earned: (s) => s.keepsakes >= 1 },
  { id: 'week_one', name: 'Week One', zh: '走過第一週', rule: '實習旅程來到第 5 天', earned: (s) => s.keepsakes >= 1 && s.day >= Math.min(5, s.total) },
  { id: 'commitment', name: 'Commitment', zh: '累積的承諾', rule: '在這台裝置累積 5 次簽到，不需連續', earned: (s) => s.keepsakes >= 5 },
  { id: 'growing_teacher', name: 'Growing Teacher', zh: '成長中的老師', rule: '實習旅程過半', earned: (s) => s.keepsakes >= 1 && s.day * 2 >= s.total },
  { id: 'together', name: 'Together', zh: '一起走到這裡', rule: '和所有夥伴一起進入最後 5 個實習日', earned: (s) => s.keepsakes >= 1 && s.total - s.day < 5 },
  { id: 'mission_complete', name: 'Mission Complete', zh: '實習完成', rule: '走完整段實習旅程', earned: (s) => s.keepsakes >= 1 && s.finished },
]

export function journeyState(days: DateString[], today: DateString, keepsakes: DateString[]): JourneyState {
  const kept = keepsakes.filter((d) => days.includes(d) && d <= today)
  const last = days.at(-1)
  return {
    day: days.filter((d) => d <= today).length, total: days.length, keepsakes: kept.length,
    // 最後一天簽到後，或實習期間已過
    finished: !!last && (today > last || (today === last && kept.includes(last))),
  }
}

/**
 * 已打開的卡片數。過去的日子一律打開，請假或沒簽到都不會留下缺口，
 * 也不會透露出勤；只有今天的卡片要簽到後才打開。
 */
export const openedCards = (days: DateString[], today: DateString, keepsakes: DateString[]) =>
  days.filter((d) => d < today || (d === today && keepsakes.includes(d))).length

export const earnedBadges = (s: JourneyState) => BADGES.filter((b) => s.total > 0 && b.earned(s))
