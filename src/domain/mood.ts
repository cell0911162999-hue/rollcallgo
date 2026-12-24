/** 簽到後的心情與打氣留言。皆為選填，不影響出勤 */
export type MoodScore = 1 | 2 | 3 | 4 | 5

/** 由正向到負向 */
export const MOODS: { score: MoodScore; label: string }[] = [
  { score: 5, label: '很好' }, { score: 4, label: '不錯' }, { score: 3, label: '普通' }, { score: 2, label: '有點累' }, { score: 1, label: '不太好' },
]

/** 回覆人數不足時不顯示平均，以免看出個人的選擇。須與資料庫 day_pulse 一致 */
export const MIN_MOOD_RESPONSES = 3
export const MAX_MESSAGE = 60

/** 平均分數對應的臉譜 */
export const nearestMood = (average: number) => MOODS.find((m) => m.score === Math.min(5, Math.max(1, Math.round(average))))!

/** 留言會公開給當日簽到的人，擋下明顯的聯絡資料。須與資料庫 day_messages 的限制一致 */
export function validateMessage(text: string): string | null {
  const body = text.trim()
  if (!body) return '請輸入留言，或選擇略過'
  if (body.length > MAX_MESSAGE) return `留言請在 ${MAX_MESSAGE} 字以內`
  if (/@|https?:|www\.|line\s*id/i.test(body) || /([0-9０-９][-\s]?){6}/.test(body)) return '請不要留下電話、帳號或網址'
  return null
}
