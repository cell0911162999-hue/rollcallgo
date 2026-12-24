import { describe, expect, it } from 'vitest'
import { createMockSnapshot, DEMO_DATE } from '../data/mock'
import { buildRows, checkInStatus, evaluateGps, groupByClass, isInternshipDay, validateSettings, windowState } from './attendance'
import { taipeiDate, toDateString } from './time'

const data = createMockSnapshot()
const s = data.settings
const at = (t: string, d = DEMO_DATE) => taipeiDate(d, t)

describe('日期與時區', () => {
  it('以台北時區判斷日期', () => {
    expect(toDateString(new Date('2027-03-23T16:30:00Z'))).toBe('2027-03-24')
    expect(toDateString(new Date('2027-03-24T15:59:00Z'))).toBe('2027-03-24')
  })
  it('排除週末、停課日與區間外，納入補課日', () => {
    expect(isInternshipDay('2027-03-15', s)).toBe(true)
    expect(isInternshipDay('2027-04-02', s)).toBe(true)
    expect(isInternshipDay('2027-04-05', s)).toBe(false)
    expect(isInternshipDay('2027-03-20', s)).toBe(false)
    expect(isInternshipDay('2027-03-20', { ...s, makeupDays: ['2027-03-20'] })).toBe(true)
    expect(isInternshipDay('2027-03-16', { ...s, holidays: ['2027-03-16'] })).toBe(false)
  })
})

describe('簽到判定', () => {
  it.each([
    ['07:19', 'before'], ['07:20', 'on_time'], ['07:50', 'on_time'],
    ['07:51', 'late'], ['08:40', 'late'], ['08:41', 'closed'],
  ])('%s 為 %s', (time, state) => expect(windowState(at(time), s)).toBe(state))

  it('定位超出範圍、精確度不足或拒絕授權皆為異常', () => {
    const read = (distanceM: number, accuracyM: number) =>
      evaluateGps({ kind: 'reading', reading: { distanceM, accuracyM } }, s).ok
    expect(read(150, 100)).toBe(true)
    expect(read(151, 10)).toBe(false)
    expect(read(10, 101)).toBe(false)
    expect(evaluateGps({ kind: 'denied' }, s).ok).toBe(false)
    expect(checkInStatus('late', false)).toBe('gps_issue')
    expect(checkInStatus('late', true)).toBe('late')
  })
})

describe('出勤總覽', () => {
  it('示範日呈現五種狀態，未簽到班級最前，定位異常次之', () => {
    const rows = buildRows(data, DEMO_DATE, DEMO_DATE, at('08:20'))
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(['present', 'missing', 'late', 'gps_issue', 'leave']))
    expect(groupByClass(rows).map((g) => g.className)).toEqual(['101', '201', '102', '202'])
  })
  it('準時截止前不列為未簽到，也不顯示未來的簽到', () => {
    const rows = buildRows(data, DEMO_DATE, DEMO_DATE, at('07:30'))
    expect(rows.filter((r) => r.status === 'pending')).toHaveLength(7)
  })
  it('不產生未來日期', () => {
    expect(buildRows(data, DEMO_DATE, '2027-04-02', at('08:20'))).toHaveLength(8)
  })
  it('新加入者不會被補記過去的未簽到', () => {
    const extra = { ...data, interns: [{ ...data.interns[0]!, id: 'new', rosterSince: DEMO_DATE }], records: [] }
    expect(buildRows(extra, s.startDate, DEMO_DATE, at('08:20'))).toHaveLength(1)
  })
})

it('設定驗證會擋下順序錯誤與空白數值', () => {
  expect(validateSettings(s)).toEqual([])
  expect(validateSettings({ ...s, endDate: '2027-03-01' })).toHaveLength(1)
  expect(validateSettings({ ...s, onTimeUntil: '07:00' })).toHaveLength(1)
  expect(validateSettings({ ...s, radiusM: NaN })).toHaveLength(1)
})
