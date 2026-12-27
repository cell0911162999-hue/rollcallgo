import type { FlowerId, StageId } from './gardenIds'
import { weekIndex } from './time'
import type { DateString } from './types'

/** 我們的實習花園：花種、成長階段、彩蛋與共同花園的排列。只做計算，不接觸出勤紀錄 */

export const FLOWERS = [
  { id: 'sunflower', name: '向日葵', meaning: '熱忱與希望' },
  { id: 'tulip', name: '鬱金香', meaning: '自信與勇氣' },
  { id: 'daisy', name: '雛菊', meaning: '純真與好奇' },
  { id: 'lavender', name: '薰衣草', meaning: '耐心與平靜' },
  { id: 'cosmos', name: '波斯菊', meaning: '自由與探索' },
  { id: 'hydrangea', name: '繡球花', meaning: '合作與連結' },
  { id: 'forget_me_not', name: '勿忘我', meaning: '回憶與陪伴' },
  { id: 'poppy', name: '罌粟花', meaning: '想像與創造' },
] as const satisfies { id: FlowerId; name: string; meaning: string }[]

export type { FlowerId, StageId }
export const flowerName = (id: FlowerId) => FLOWERS.find((f) => f.id === id)!.name

/** from：實習日為 15 天時，澆水幾次進入這個階段；其他天數依比例換算 */
export const STAGES = [
  { id: 'seed', from: 1, name: '種子', message: '種下了' },
  { id: 'sprout', from: 2, name: '發芽', message: '發芽了' },
  { id: 'seedling', from: 4, name: '幼苗', message: '長出新葉子了' },
  { id: 'growing', from: 6, name: '長高', message: '又長高了' },
  { id: 'bud', from: 9, name: '花苞', message: '有花苞了' },
  { id: 'opening', from: 12, name: '初綻', message: '快要開了' },
  { id: 'bloom', from: 15, name: '盛開', message: '盛開了' },
] as const satisfies { id: StageId; from: number; name: string; message: string }[]

/** count 為澆水次數，或共同花園已走過的實習日數。門檻相同時取較後面的階段 */
export function stageFor(count: number, total: number): (typeof STAGES)[number] | null {
  if (total <= 0 || count <= 0) return null
  return STAGES.findLast((s) => count >= Math.ceil((total * s.from) / 15)) ?? STAGES[0]
}

export type Decoration = 'butterfly' | 'bee' | 'rainbow' | 'bench' | 'bird' | 'ladybug' | 'sign'

export interface GardenView {
  stage: StageId | null
  decorations: Decoration[]
  caption: string
}

/**
 * 共同花園在某一天的樣子，只依實習行事曆決定，因此看不出誰簽到或缺席。
 * watered：全體澆水是否達到匿名里程碑。
 */
export function gardenOn(date: DateString, days: DateString[], watered = false): GardenView {
  const passed = days.filter((d) => d <= date)
  const day = passed.length
  const total = days.length
  if (!day) return { stage: null, decorations: [], caption: '花園還沒開始，種子正在路上。' }

  const weeks = [...new Set(days.map(weekIndex))]
  /** 第 n 週最後一個實習日已到 */
  const weekDone = (n: number) => weeks.length > n && days.findLast((d) => weekIndex(d) === weeks[n - 1])! <= date
  const steps: [boolean, Decoration[], string][] = [
    [true, [], '種下一顆教育的種子，也種下早起的命運。'],
    [weekDone(1), ['butterfly'], '植物需要陽光，實習生需要週末。'],
    [watered, ['rainbow'], '給花園一個正增強！'],
    [day * 2 > total, ['bee'], '恭喜！大家的教育愛正在最近發展區茁壯。'],
    [weekDone(2), ['bench'], '本週形成性評量：成功活到星期五。'],
    [weeks.length > 1 && weekIndex(passed.at(-1)!) === weeks.at(-1), ['bird', 'ladybug'], '花苞即將綻放，實習生即將放假。'],
    [day === total, ['sign'], '各自盛開，共同成長。'],
  ]
  const reached = steps.filter(([on]) => on)
  return {
    stage: stageFor(day, total)!.id,
    decorations: reached.flatMap(([, items]) => items),
    caption: reached.at(-1)![2],
  }
}

export interface Plot { flower: FlowerId; x: number; y: number; scale: number }

/** 三排固定花位，由後往前。座標對應 GardenScene 的 360 × 330 畫布 */
const ROWS = [
  { y: 200, scale: 0.62, xs: [34, 92, 150, 210, 268, 326] },
  { y: 255, scale: 0.8, xs: [52, 118, 182, 246, 308] },
  { y: 318, scale: 0.94, xs: [46, 134, 226, 314] },
]

/**
 * 花位數固定，只反映有哪些花種，不反映人數，也沒有任何一格對應到特定的人。
 * 選種者太少時改用全部花種，避免從花色猜出是誰。
 */
export function gardenPlots(species: FlowerId[]): Plot[] {
  const all = FLOWERS.map((f) => f.id)
  const used = all.filter((id) => species.includes(id))
  const pool = used.length >= 3 ? used : all
  return ROWS.flatMap(({ y, scale, xs }, row) =>
    xs.map((x, i) => ({ flower: pool[(row * 3 + i) % pool.length]!, x, y: y + (i % 2 ? 4 : -4), scale })))
}
