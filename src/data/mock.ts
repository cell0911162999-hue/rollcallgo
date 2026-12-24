/**
 * 虛構測試資料。所有姓名、學校、電話與信箱皆為編造，不對應任何真實人物。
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
  opensAt: '06:30',
  closesAt: '07:30',
}

const people: [code: string, name: string, className: string][] = [
  ['T101-1', '林予安', '101'], ['T101-2', '陳柏睿', '101'],
  ['T102-1', '黃子晴', '102'], ['T102-2', '吳承翰', '102'],
  ['T201-1', '張語彤', '201'], ['T201-2', '李宥廷', '201'],
  ['T202-1', '王思妤', '202'], ['T202-2', '周冠宇', '202'],
]

const interns: Intern[] = people.map(([code, name, className]) => ({
  id: `mock-${code.toLowerCase()}`,
  code, name, className,
  university: '虛構示範大學',
  publicConsent: true,
  phone: `0900${className}00${code.at(-1)}`,
  email: `${code.toLowerCase()}@example.com`,
  rosterSince: settings.startDate,
}))

function record(internId: string, date: string, status: RecordedStatus, time?: string, note?: string): AttendanceRecord {
  return {
    id: `${internId}-${date}`, internId, date, status, note,
    receiptCode: time && `DEMO-${date.slice(5).replace('-', '')}-${internId.slice(-5).replace('-', '')}`.toUpperCase(),
    checkInAt: time && taipeiDate(date, time).toISOString(),
  }
}

/** 歷史紀錄以固定規則產生，每次載入結果一致；示範日另外指定 */
function pastRecords(): AttendanceRecord[] {
  const days = dateRange(settings.startDate, addDays(DEMO_DATE, -1)).filter((d) => isInternshipDay(d, settings))
  return days.flatMap((date, di) =>
    interns.flatMap((intern, pi) => {
      const key = (di * 5 + pi * 3) % 23
      if (key === 7) return [] // 未簽到，主任尚未處理
      if (key === 11) return [record(intern.id, date, 'leave', undefined, '事假')]
      if (key === 15) return [record(intern.id, date, 'absent', undefined, '已聯繫，確認未到校')]
      if (key === 19) return [record(intern.id, date, 'present', undefined, '手機沒電，現場確認已到校')]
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
  record(id(6), DEMO_DATE, 'leave', undefined, '事假'),
  record(id(7), DEMO_DATE, 'present', '07:05'),
]

export const createMockSnapshot = (): Snapshot =>
  structuredClone({
    interns, settings,
    records: [...pastRecords(), ...todayRecords],
    contactLogs: [], notes: [], closures: [], audit: [],
  })

/** 匯入示範：含新增、更新與各種錯誤列 */
export const SAMPLE_IMPORT: unknown[][] = [
  ['實習編號', '姓名', '實習班級', '就讀學校', '手機', 'Email', '同意公開'],
  ['T101-3', '許安琪', '101', '虛構示範大學', 900000103, 't101-3@example.com', '是'],
  ['T202-3', '蔡明軒', '202', '虛構示範大學', '0900-000-203', '', '否'],
  ['T102-2', '吳承翰', '201', '虛構示範大學', '0900102002', 't102-2@example.com', '是'],
  ['T201-3', '', '201', '虛構示範大學', '0900000204', 't201-3@example.com', '是'],
  ['T101-3', '曾雅筑', '一年一班', '虛構示範大學', '12345', 't101-4@example.com', '是'],
]
