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

/** 每個實習日解鎖一張卡：主題與原創語錄，非引用自他人著作 */
export const CARDS: { title: string; en: string; zh: string }[] = [
  { title: '踏進教室', en: 'A lesson begins the moment a child feels noticed.', zh: '孩子感到被看見的那一刻，課就開始了。' },
  { title: '問一個好問題', en: 'You do not need every answer to ask a good question.', zh: '不必知道所有答案，也能問出好問題。' },
  { title: '兩種語言', en: 'Two languages, one warm classroom.', zh: '兩種語言，同一間溫暖的教室。' },
  { title: '慢下來等', en: 'Slow down. Someone is just about to understand.', zh: '慢一點，有人就快懂了。' },
  { title: '一起勇敢', en: 'Mistakes are how a classroom learns to be brave.', zh: '教室是在一次次出錯中，學會勇敢的。' },
  { title: '先聽再說', en: 'Listen first; the plan can wait a minute.', zh: '先聽孩子說，教案可以等一分鐘。' },
  { title: '日常的力量', en: 'Small routines hold up big days.', zh: '小小的日常，撐起重要的日子。' },
  { title: '看見眼前的孩子', en: 'Teach the child in front of you, not the page behind you.', zh: '教眼前的孩子，而不是身後的那一頁。' },
  { title: '打開一扇窗', en: 'A new word is a new window. Open one today.', zh: '每個新單字都是一扇窗，今天也開一扇。' },
  { title: '保持從容', en: 'Your calm is part of the lesson.', zh: '你的從容，也是課程的一部分。' },
  { title: '明天再試', en: 'Watch, try, reflect, and try again tomorrow.', zh: '觀察、嘗試、回想，明天再試一次。' },
  { title: '交換點子', en: 'Good teachers borrow ideas and return them better.', zh: '好老師會借用點子，再把它變得更好還回去。' },
  { title: '教室裡的笑聲', en: 'Laughter means the room feels safe.', zh: '有笑聲，代表這裡讓人安心。' },
  { title: '悄悄長大', en: 'Growth is quiet, but the children will hear it.', zh: '成長很安靜，但孩子聽得見。' },
  { title: '教學相長', en: 'You came to learn to teach, and you taught us to learn.', zh: '你來學習教書，也教會了我們學習。' },
]

export const cardFor = (day: number) => CARDS[(Math.max(1, day) - 1) % CARDS.length]!
