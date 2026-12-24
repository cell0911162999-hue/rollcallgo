/**
 * 虛構測試資料。所有姓名皆為編造，不對應任何真實人物。
 * 嚴禁在此檔放入真實個資。
 */
import { isInternshipDay } from '../domain/attendance'
import { addDays, dateRange, taipeiDate } from '../domain/time'
import type { AttendanceRecord, Intern, RecordedStatus, Settings, Snapshot } from '../domain/types'

export const DEMO_DATE = '2027-03-24'
export const DEMO_TIME = '07:10'

const settings: Settings = {
  schoolName: '臺北市民族國小',
  startDate: '2027-03-15',
  endDate: '2027-04-02',
  holidays: [],
  makeupDays: [],
}

const people: [name: string, className: string][] = [
  ['林予安', '101'], ['陳柏睿', '101'], ['黃子晴', '102'], ['吳承翰', '102'],
  ['張語彤', '201'], ['李宥廷', '201'], ['王思妤', '202'], ['周冠宇', '202'],
]

const interns: Intern[] = people.map(([name, className], i) => ({
  id: `mock-${i + 1}`, name, className, activeFrom: settings.startDate,
}))

function record(internId: string, date: string, status: RecordedStatus, time?: string): AttendanceRecord {
  const at = taipeiDate(date, time ?? '08:00').toISOString()
  return {
    id: `${internId}-${date}`, internId, date, status, checkInAt: time && at,
    source: time ? 'self' : 'manual', createdAt: at, updatedAt: at,
  }
}

/** 歷史紀錄以固定規則產生，每次載入結果一致；示範日另外指定 */
function pastRecords(): AttendanceRecord[] {
  const days = dateRange(settings.startDate, addDays(DEMO_DATE, -1)).filter((d) => isInternshipDay(d, settings))
  return days.flatMap((date, di) =>
    interns.flatMap((intern, pi) => {
      const key = (di * 5 + pi * 3) % 23
      if (key === 7) return [] // 未簽到，主任尚未處理
      if (key === 11) return [record(intern.id, date, 'leave')]
      if (key === 15) return [record(intern.id, date, 'absent')]
      if (key === 19) return [record(intern.id, date, 'present')]
      return [record(intern.id, date, 'present', `07:0${(di * 7 + pi * 4) % 10}`)]
    }),
  )
}

const id = (i: number) => interns[i]!.id
/** 101 班與 201 班尚未到齊，102 班全到，202 班一人請假 */
const todayRecords = [
  record(id(0), DEMO_DATE, 'present', '06:58'),
  record(id(2), DEMO_DATE, 'present', '07:02'),
  record(id(3), DEMO_DATE, 'present', '06:51'),
  record(id(6), DEMO_DATE, 'leave'),
  record(id(7), DEMO_DATE, 'present', '07:05'),
]

/** 已簽到的四人之中，四人選了心情、兩人留言 */
export const DEMO_MOODS = [5, 4, 4, 3]
const DEMO_MESSAGES = ['今天的教室很明亮，大家加油！', '第八天了，謝謝一起備課的夥伴。']

export const createMockSnapshot = (): Snapshot =>
  structuredClone({
    environment: 'test', interns, settings, retention: { rosterPublic: true },
    directors: ['主任一', '主任二', '主任三'].map((title, i) => ({ id: `director-${i + 1}`, title, devices: 0, self: false })),
    records: [...pastRecords(), ...todayRecords], closures: [], audit: [],
    pulse: { date: DEMO_DATE, responses: 0, average: null, messages: DEMO_MESSAGES.map((body, i) => ({ id: `message-${i}`, body })) },
  })

/** 匯入示範：含新增、已存在與錯誤列，並示範多餘欄位會被略過 */
export const SAMPLE_IMPORT: unknown[][] = [
  ['實習班級', '姓名', '備用欄位'],
  [101, '許安琪', '不會讀入'],
  ['202', '蔡明軒', '不會讀入'],
  ['102', '吳承翰', ''],
  ['201', '', ''],
  ['一年一班', '曾雅筑', ''],
  ['101', '許安琪', ''],
]
