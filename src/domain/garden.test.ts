import { describe, expect, it } from 'vitest'
import { FLOWERS, gardenOn, gardenPlots, stageFor } from './garden'
import { dateRange, weekday } from './time'

const days = dateRange('2027-03-15', '2027-04-02').filter((d) => ![0, 6].includes(weekday(d)))

describe('花園', () => {
  it('十五天依規格經過七個階段', () => {
    const ids = Array.from({ length: 16 }, (_, i) => stageFor(i, 15)?.id ?? null)
    expect(ids).toEqual([null, 'seed', 'sprout', 'sprout', 'seedling', 'seedling', 'growing', 'growing', 'growing', 'bud', 'bud', 'bud', 'opening', 'opening', 'opening', 'bloom'])
  })
  it('其他天數依比例換算，只有全部走完才盛開；沒有實習日時安全略過', () => {
    expect(stageFor(1, 0)).toBeNull()
    for (const total of [1, 2, 3, 4, 7, 14, 16, 30]) {
      expect(stageFor(1, total)).not.toBeNull()
      expect(stageFor(total, total)!.id).toBe('bloom')
      if (total > 1) expect(stageFor(total - 1, total)!.id).not.toBe('bloom')
    }
  })
  it('彩蛋依行事曆逐步出現，之後不會消失', () => {
    expect(gardenOn('2027-03-14', days)).toMatchObject({ stage: null, decorations: [] })
    expect(gardenOn('2027-03-01', [])).toMatchObject({ stage: null })
    const at = (d: string) => gardenOn(d, days).decorations
    expect(at('2027-03-18')).toEqual([])
    expect(at('2027-03-19')).toEqual(['butterfly'])
    expect(at('2027-03-24')).toEqual(['butterfly', 'bee'])
    expect(at('2027-03-26')).toEqual(['butterfly', 'bee', 'bench'])
    expect(at('2027-03-29')).toEqual(['butterfly', 'bee', 'bench', 'bird', 'ladybug'])
    expect(at('2027-04-02')).toEqual(['butterfly', 'bee', 'bench', 'bird', 'ladybug', 'sign'])
    // 週五放假時，第一週在週四結束
    expect(gardenOn('2027-03-18', days.filter((d) => d !== '2027-03-19')).decorations).toEqual(['butterfly'])
  })
  it('花位數固定，不透露人數；花種太少時混入全部花種', () => {
    const all = FLOWERS.map((f) => f.id)
    const used = (s: typeof all) => new Set(gardenPlots(s).map((p) => p.flower))
    expect(gardenPlots(all)).toHaveLength(15)
    expect(gardenPlots(['tulip', 'daisy', 'poppy'])).toHaveLength(15)
    expect(used(all).size).toBe(8)
    expect(used(['tulip', 'daisy', 'poppy'])).toEqual(new Set(['tulip', 'daisy', 'poppy']))
    expect(used(['tulip'])).toEqual(used(all))
    // 與選種先後無關
    expect(gardenPlots(['poppy', 'tulip', 'daisy'])).toEqual(gardenPlots(['tulip', 'daisy', 'poppy']))
  })
})
