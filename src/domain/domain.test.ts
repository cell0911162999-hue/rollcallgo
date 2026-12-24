import { describe, expect, it } from 'vitest'
import { createMockSnapshot, DEMO_DATE } from '../data/mock'
import { detectInAppBrowser } from '../services/location'
import { buildRows, internshipDays } from './attendance'
import { briefing, dailySummary } from './briefing'
import { distanceM, evaluateLocation, validateGeofence } from './geofence'
import { BADGES, earnedBadges, journeyState, QUOTES } from './journey'
import { taipeiDate } from './time'

const data = createMockSnapshot()
const s = data.settings

describe('地理圍欄', () => {
  it('Haversine 距離', () => {
    expect(distanceM(0, 0, 0.01, 0)).toBe(1112)
    expect(distanceM(0, 179.999, 0, -179.999)).toBe(222) // 跨越換日線
  })
  it('未設定座標時不猜測位置', () => {
    expect(evaluateLocation({ kind: 'position', latitude: 0, longitude: 0, accuracyM: 5 }, { ...s, latitude: null, longitude: null }))
      .toEqual({ verdict: 'not_configured' })
  })
  it('設定驗證', () => {
    expect(validateGeofence(s)).toEqual([])
    expect(validateGeofence({ ...s, latitude: null })).toHaveLength(1)
    expect(validateGeofence({ ...s, maxAccuracyM: 200 })).toHaveLength(1)
    expect(validateGeofence({ ...s, latitude: null, longitude: null, locationConfirmed: true })).toHaveLength(1)
  })
  it('辨識內建瀏覽器', () => {
    expect(detectInAppBrowser('Mozilla/5.0 (iPhone) AppleWebKit Safari Line/14.0.0')).toBe('LINE')
    expect(detectInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36')).toBeNull()
    expect(detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Version/17.0 Mobile Safari/604.1')).toBeNull()
  })
})

describe('晨間簡報', () => {
  const rows = buildRows(data, DEMO_DATE, DEMO_DATE, taipeiDate(DEMO_DATE, '08:20'))
  it('實到不計入定位待確認者', () => {
    expect(briefing(rows)).toMatchObject({ expected: 8, arrived: 5, present: 4, late: 1, missing: 1, leave: 1, review: 1, settled: false })
  })
  it('摘要標示測試資料，且不含聯絡資料與請假事由', () => {
    const text = dailySummary({ schoolName: '學校', date: DEMO_DATE, rows, contactLogs: [], note: '', isTest: true })
    expect(text).toContain('【測試資料】')
    expect(text).toContain('未簽到：101 陳柏睿（尚未聯繫）')
    expect(text).toContain('請假：202 王思妤')
    expect(text).not.toMatch(/病假|0900|@/)
  })
})

describe('實習旅程', () => {
  const days = internshipDays(s)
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
    expect(new Set(QUOTES.map((q) => q.en)).size).toBe(15)
    expect(QUOTES.every((q) => q.en && q.zh)).toBe(true)
  })
})
