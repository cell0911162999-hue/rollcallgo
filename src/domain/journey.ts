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

/** 例：Day 08 / 15 */
export const dayLabel = (day: number, total: number) => `Day ${String(day).padStart(2, '0')} / ${total}`

export const earnedBadges = (s: JourneyState) => BADGES.filter((b) => s.total > 0 && b.earned(s))

/** 原創語錄，非引用自他人著作 */
export const QUOTES: { en: string; zh: string }[] = [
  { en: 'A lesson begins the moment a child feels noticed.', zh: '孩子感到被看見的那一刻，課就開始了。' },
  { en: 'You do not need every answer to ask a good question.', zh: '不必知道所有答案，也能問出好問題。' },
  { en: 'Two languages, one warm classroom.', zh: '兩種語言，同一間溫暖的教室。' },
  { en: 'Slow down. Someone is just about to understand.', zh: '慢一點，有人就快懂了。' },
  { en: 'Mistakes are how a classroom learns to be brave.', zh: '教室是在一次次出錯中，學會勇敢的。' },
  { en: 'Listen first; the plan can wait a minute.', zh: '先聽孩子說，教案可以等一分鐘。' },
  { en: 'Small routines hold up big days.', zh: '小小的日常，撐起重要的日子。' },
  { en: 'Teach the child in front of you, not the page behind you.', zh: '教眼前的孩子，而不是身後的那一頁。' },
  { en: 'A new word is a new window. Open one today.', zh: '每個新單字都是一扇窗，今天也開一扇。' },
  { en: 'Your calm is part of the lesson.', zh: '你的從容，也是課程的一部分。' },
  { en: 'Watch, try, reflect, and try again tomorrow.', zh: '觀察、嘗試、回想，明天再試一次。' },
  { en: 'Good teachers borrow ideas and return them better.', zh: '好老師會借用點子，再把它變得更好還回去。' },
  { en: 'Laughter means the room feels safe.', zh: '有笑聲，代表這裡讓人安心。' },
  { en: 'Growth is quiet, but the children will hear it.', zh: '成長很安靜，但孩子聽得見。' },
  { en: 'You came to learn to teach, and you taught us to learn.', zh: '你來學習教書，也教會了我們學習。' },
]

export const quoteFor = (day: number) => QUOTES[(Math.max(1, day) - 1) % QUOTES.length]!
