import { describe, expect, it } from 'vitest'
import { createMockSnapshot, DEMO_DATE } from '../data/mock'
import { buildRows, classState, groupByClass, isInternshipDay, validateSettings, windowState } from './attendance'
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
  it.each([['06:29', 'before'], ['06:30', 'open'], ['07:30', 'open'], ['07:31', 'closed']])(
    '%s 為 %s', (time, state) => expect(windowState(at(time), s)).toBe(state))
})

describe('出勤總覽', () => {
  it('未簽到人數多的班級最前，沒有遲到狀態', () => {
    const rows = buildRows(data, DEMO_DATE, DEMO_DATE, at('07:10'))
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(['present', 'missing', 'leave']))
    expect(groupByClass(rows).map((g) => [g.className, g.missing])).toEqual([['201', 2], ['101', 1], ['102', 0], ['202', 0]])
  })
  it('班內未簽到者在前；有人請假時不稱為全員到齊', () => {
    const groups = groupByClass(buildRows(data, DEMO_DATE, DEMO_DATE, at('07:10')))
    expect(groups[1]!.rows.map((r) => r.intern.name)).toEqual(['陳柏睿', '林予安'])
    expect(groups.map((g) => classState(g.rows))).toEqual(['incomplete', 'incomplete', 'all_present', 'complete'])
  })
  it('截止後仍為未簽到，不自動判定缺席', () => {
    const rows = buildRows(data, DEMO_DATE, DEMO_DATE, at('12:00'))
    expect(rows.filter((r) => r.status === 'missing')).toHaveLength(3)
    expect(rows.some((r) => r.status === 'absent')).toBe(false)
  })
  it('不顯示尚未發生的簽到', () => {
    expect(buildRows(data, DEMO_DATE, DEMO_DATE, at('06:30')).filter((r) => r.status === 'present')).toHaveLength(0)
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
  expect(validateSettings({ ...s, closesAt: '06:00' })).toHaveLength(1)
})
