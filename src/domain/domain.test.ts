import { describe, expect, it } from 'vitest'
import { createMockSnapshot, DEMO_DATE } from '../data/mock'
import { buildRows, hasEnded, internshipDays } from './attendance'
import { briefing, dailySummary } from './briefing'
import { BADGES, earnedBadges, CARDS, journeyState, openedCards } from './journey'
import { DATED_QUOTES, QUOTES, quoteFor } from './quotes'
import { dateRange, taipeiDate, weekday } from './time'

const data = createMockSnapshot()
const s = data.settings

describe('晨間簡報', () => {
  const rows = buildRows(data, DEMO_DATE, DEMO_DATE, taipeiDate(DEMO_DATE, '07:10'))
  it('四種狀態人數', () => {
    expect(briefing(rows)).toMatchObject({ expected: 8, present: 4, missing: 3, leave: 1, absent: 0, settled: false })
  })
  it('摘要標示測試資料，只含班級、姓名與狀態', () => {
    const text = dailySummary({ schoolName: '學校', date: DEMO_DATE, rows, isTest: true })
    expect(text).toContain('【測試資料】')
    expect(text).toContain('未簽到：101 陳柏睿、201 張語彤')
    expect(text).toContain('請假：202 王思妤')
  })
})

describe('實習旅程', () => {
  const days = internshipDays(s)
  it('最後一個實習日之後才算結束', () => {
    expect([hasEnded('2027-04-02', days), hasEnded('2027-04-03', days), hasEnded('2027-04-03', [])]).toEqual([false, true, false])
  })
  it('今天的卡片簽到後才打開，過去的日子不留缺口', () => {
    expect(openedCards(days, '2027-03-14', [])).toBe(0)
    expect(openedCards(days, '2027-03-15', [])).toBe(0)
    expect(openedCards(days, '2027-03-15', ['2027-03-15'])).toBe(1)
    expect(openedCards(days, '2027-03-17', ['2027-03-15'])).toBe(2)
    expect(openedCards(days, '2027-04-03', [])).toBe(15)
    expect(new Set(CARDS.map((c) => c.title)).size).toBe(15)
  })
  const ids = (today: string, kept: string[]) => earnedBadges(journeyState(days, today, kept)).map((b) => b.id)
  it('依實習日計算進度', () => {
    expect(days).toHaveLength(15)
    expect(journeyState(days, '2027-03-14', []).day).toBe(0)
    expect(journeyState(days, '2027-03-21', []).day).toBe(5)
    expect(journeyState(days, '2027-04-02', []).finished).toBe(false)
    expect(journeyState(days, '2027-04-02', ['2027-04-02']).finished).toBe(true)
    expect(journeyState(days, '2027-04-03', []).finished).toBe(true)
  })
  it('缺席或請假不會失去徽章，只簽到一次也能走完旅程', () => {
    expect(ids('2027-03-15', ['2027-03-15'])).toEqual(['first_step'])
    expect(ids('2027-04-03', ['2027-03-15'])).toEqual(['first_step', 'week_one', 'growing_teacher', 'together', 'mission_complete'])
    expect(ids('2027-04-03', days)).toHaveLength(BADGES.length)
  })
  it('沒有本機紀念時不顯示徽章；非實習日的紀念不計', () => {
    expect(ids('2027-04-03', ['2027-03-20'])).toEqual([])
  })
  it('15 則雙語語錄且不重複', () => {
    expect(new Set(CARDS.map((q) => q.en)).size).toBe(15)
    expect(CARDS.every((q) => q.en && q.zh)).toBe(true)
  })
})

describe('每日金句', () => {
  const days = dateRange('2027-03-15', '2027-04-02').filter((d) => ![0, 6].includes(weekday(d)))
  it('原定的十五天都使用專屬金句', () => {
    expect(Object.keys(DATED_QUOTES)).toEqual(days)
    for (const d of days) expect(quoteFor(d, days, 'a')).toBe(DATED_QUOTES[d]!.text)
  })
  it('行事曆調整後，不再成立的進度金句改依時機選取', () => {
    const shorter = days.filter((d) => d !== '2027-04-02')
    expect(quoteFor('2027-04-01', shorter, 'a')).toBe('恭喜全劇終！教育之路，未完待續。')
    expect(quoteFor('2027-03-16', shorter, 'a')).toBe(DATED_QUOTES['2027-03-16']!.text)
    expect(quoteFor('2027-04-02', [...days, '2027-04-06'], 'a')).toBe('再一次早起，就能完成這項史詩任務。')
  })
  it('沒有指定日期時，特別時機各出現一次，其餘使用一般金句', () => {
    const other = dateRange('2027-05-03', '2027-05-21').filter((d) => ![0, 6].includes(weekday(d)))
    const seen = Object.fromEntries(other.map((d) => [d, quoteFor(d, other, 'a')]).filter(([, q]) => !QUOTES.includes(q!)))
    expect(seen).toEqual({
      '2027-05-03': '歡迎進入教育實境秀！',
      '2027-05-05': '星期三了，星期五正在向你招手。',
      '2027-05-07': '恭喜完成新手村！',
      '2027-05-10': '歡迎回鍋，教育副本第二章已開啟。',
      '2027-05-12': '恭喜！你的實習進度已突破 50%。',
      '2027-05-17': '最終章開啟，請珍惜剩下的早起時光。',
      '2027-05-20': '再一次早起，就能完成這項史詩任務。',
      '2027-05-21': '恭喜全劇終！教育之路，未完待續。',
    })
  })
  it('一般金句同一人同一天固定，連續 40 天不重複', () => {
    const month = dateRange('2026-12-01', '2027-01-09')
    const pick = () => month.map((d) => quoteFor(d, [], '00000000-0000-4000-8000-000000000001'))
    expect(pick()).toEqual(pick())
    expect(new Set(pick()).size).toBe(40)
    expect(QUOTES).toHaveLength(40)
  })
})
