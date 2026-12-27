import { weekday } from './time'
import type { DateString } from './types'

/**
 * 簽到成功後的每日幽默金句。優先順序：指定日期、特別時機、一般金句。
 * 只依行事曆、日期與內部識別碼決定，
 * 不讀取也不儲存任何資料，因此同一人同一天在任何裝置看到的都相同。
 */
interface DatedQuote {
  text: string
  /** 內容提到進度時，行事曆調整後仍須成立才使用，否則改用其他金句 */
  fits?(day: number, total: number): boolean
}

/** 依 2027-03-15 至 04-02 的十五個平日撰寫 */
export const DATED_QUOTES: Record<DateString, DatedQuote> = {
  '2027-03-15': { text: '歡迎進入教育實境秀，本節目沒有重播。' },
  '2027-03-16': { text: '人已到校，靈魂仍在通勤途中。' },
  '2027-03-17': { text: '根據馬斯洛需求層次理論，我現在最需要睡眠。' },
  '2027-03-18': { text: '教育愛已啟動，咖啡因載入中。' },
  '2027-03-19': { text: '恭喜完成新手村！週末休息權已解鎖。' },
  '2027-03-22': { text: '歡迎回到教育現場，第二章正式開啟。' },
  '2027-03-23': { text: '今日出席率 100%，精神出席率另計。' },
  '2027-03-24': { text: '實習正式過半！請給自己一個正增強。', fits: (day, total) => day * 2 >= total && (day - 1) * 2 < total },
  '2027-03-25': { text: '皮亞傑說要適應環境，於是我適應了早起。' },
  '2027-03-26': { text: '本週形成性評量：成功活到星期五。' },
  '2027-03-29': { text: '最終章開啟，教師養成進度突破 70%。', fits: (day, total) => day / total > 0.7 && day < total },
  '2027-03-30': { text: '理論與實務的距離，這三週深有體會。' },
  '2027-03-31': { text: '你以為你在觀察學生，其實學生也在觀察你。' },
  '2027-04-01': { text: '今天是愚人節，但明天實習結束是真的。', fits: (day, total) => day === total - 1 },
  '2027-04-02': { text: '恭喜通過教育現場的形成性評量，教師之路未完待續！', fits: (day, total) => day === total },
}

export const QUOTES = [
  '早起的實習生有教甄考。',
  '教育理想已上線，睡眠品質已下線。',
  '今天也是在最近發展區努力求生的一天。',
  '打卡是一種行為，早起是一種修行。',
  '史金納的正增強：打卡成功，獎勵自己一杯咖啡。',
  '今日認知負荷：尚未開機。',
  '鷹架還沒搭好，人已經到校。',
  '教案可以修改，鬧鐘不能重來。',
  '今天也在建構自己的教師身分。',
  '教育理論告訴我要因材施教，身體告訴我要因時睡覺。',
  '今日任務：將教育理論轉化為生存技能。',
  '成功抵抗棉被的誘惑，自我效能感提升。',
  '布魯姆認知層次第一關：記得起床。',
  '今日經驗值 +100，睡眠值 −50。',
  '床很想你，但學校更需要你。',
  '今日份的社會化正式開始。',
  '成功打卡，暫時免除人事主任的關懷。',
  '教師專業成長中，請勿關閉電源。',
  '今天也是觀察別人，以及被別人觀察的一天。',
  '教育即生活，實習即早起。',
  '今日隱藏課程：時間管理。',
  '請以成長型思維面對今天的睡眠不足。',
  '成就解鎖：比小學生早到學校。',
  '教師的專業素養，從聽見第一聲鬧鐘開始。',
  '今日份的教育熱忱已成功報到。',
  '每一次打卡，都是教師養成的歷程性評量。',
  '自律是能力，準時是超能力。',
  '教育現場沒有標準答案，但打卡有。',
  '今日學習目標：平安度過今天。',
  '感謝你為本校今日的實習生出席率做出貢獻。',
  '打卡成功！教師證又近了一步。',
  '今天也是努力成為理想教師的一天。',
  '理論與實務的距離，等一下就知道了。',
  '成功抵達！今天最大的困難已經克服。',
  '今日電量不足，請以掌聲充電。',
  '雖然沒睡飽，但至少沒睡過頭。',
  '恭喜解鎖今日的早起成就！',
  '今日副本已開啟，請準備接受學生的隨機提問。',
  '教師養成計畫持續進行中……',
  '今日簽到成功，教育宇宙感謝你的貢獻。',
]

/** 依實習行事曆自動判斷的時機，日期調整後仍然適用 */
function milestoneQuote(date: DateString, days: DateString[]): string | undefined {
  const day = days.indexOf(date) + 1
  const total = days.length
  const first = (dow: number) => days.find((d) => weekday(d) === dow) === date
  /** 以星期一為始的週次 */
  const week = (d: DateString) => Math.floor((Date.parse(d) / 86_400_000 + 3) / 7)
  const weekNumber = week(date) - week(days[0]!) + 1
  if (day === total) return '恭喜全劇終！教育之路，未完待續。'
  if (day === total - 1) return '再一次早起，就能完成這項史詩任務。'
  if (day === 1) return '歡迎進入教育實境秀！'
  if (day * 2 > total && (day - 1) * 2 <= total) return '恭喜！你的實習進度已突破 50%。'
  if (week(date) === week(days.at(-1)!) && week(days[day - 2]!) !== week(date)) return '最終章開啟，請珍惜剩下的早起時光。'
  if (weekNumber === 2 && weekday(date) === 1) return '歡迎回鍋，教育副本第二章已開啟。'
  if (first(3)) return '星期三了，星期五正在向你招手。'
  if (first(5)) return '恭喜完成新手村！'
}

function hash(text: string): number {
  let h = 0
  for (const c of text) h = (h * 31 + c.codePointAt(0)!) >>> 0
  return h
}

export function quoteFor(date: DateString, days: DateString[], internId: string): string {
  const dated = DATED_QUOTES[date]
  const day = days.indexOf(date) + 1
  if (day > 0) {
    if (dated && (!dated.fits || dated.fits(day, days.length))) return dated.text
    const milestone = milestoneQuote(date, days)
    if (milestone) return milestone
  }
  // 每過一天跳 7 則；7 與 40 互質，同一人連續 40 天內不會重複
  const dayNumber = Date.parse(date) / 86_400_000
  return QUOTES[(hash(internId) + dayNumber * 7) % QUOTES.length]!
}
