/**
 * 虛構測試資料。所有姓名、學校、電話與信箱皆為編造，不對應任何真實人物。
 * 嚴禁在此檔放入真實個資。
 */
import { isInternshipDay } from '../domain/attendance'
import { addDays, dateRange, taipeiDate } from '../domain/time'
import type { AttendanceRecord, Intern, RecordedStatus, Settings, Snapshot } from '../domain/types'

export const DEMO_DATE = '2027-03-24'
export const DEMO_TIME = '08:20'

const settings: Settings = {
  schoolName: '臺北市民族國小',
  startDate: '2027-03-15',
  endDate: '2027-04-02',
  holidays: [],
  makeupDays: [],
  opensAt: '07:20',
  onTimeUntil: '07:50',
  closesAt: '08:40',
  // 刻意使用整數示意座標，並非學校實際位置
  latitude: 25.05,
  longitude: 121.55,
  radiusM: 150,
  maxAccuracyM: 100,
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
  phone: `0900${className}00${code.at(-1)}`,
  email: `${code.toLowerCase()}@example.com`,
  rosterSince: settings.startDate,
}))

function record(
  internId: string, date: string, status: RecordedStatus, time?: string,
  gps?: AttendanceRecord['gps'], note?: string,
): AttendanceRecord {
  return {
    id: `${internId}-${date}`, internId, date, status, note, gps,
    checkInAt: time && taipeiDate(date, time).toISOString(),
  }
}

/** 歷史紀錄以固定規則產生，每次載入結果一致；例外日另外指定 */
function pastRecords(): AttendanceRecord[] {
  const days = dateRange(settings.startDate, addDays(DEMO_DATE, -1)).filter((d) => isInternshipDay(d, settings))
  return days.flatMap((date, di) =>
    interns.flatMap((intern, pi) => {
      const key = (di * 5 + pi * 3) % 23
      if (key === 7) return [] // 未簽到
      if (key === 11) return [record(intern.id, date, 'leave', undefined, undefined, '事假')]
      const gps = { distanceM: 18 + ((di * 13 + pi * 29) % 90), accuracyM: 8 + ((di * 7 + pi * 5) % 25) }
      if (key === 4 || key === 19) return [record(intern.id, date, 'late', `07:${53 + (pi % 6)}`, gps)]
      if (key === 15) {
        return [record(intern.id, date, 'gps_issue', '07:44', { distanceM: 90, accuracyM: 380 }, '定位精確度不足')]
      }
      return [record(intern.id, date, 'present', `07:${28 + ((di * 7 + pi * 4) % 21)}`, gps)]
    }),
  )
}

const id = (i: number) => interns[i]!.id
const todayRecords = [
  record(id(0), DEMO_DATE, 'present', '07:38', { distanceM: 42, accuracyM: 12 }),
  // id(1) 陳柏睿：未簽到
  record(id(2), DEMO_DATE, 'late', '07:58', { distanceM: 35, accuracyM: 15 }),
  record(id(3), DEMO_DATE, 'present', '07:41', { distanceM: 61, accuracyM: 18 }),
  record(id(4), DEMO_DATE, 'gps_issue', '07:43', { distanceM: 860, accuracyM: 25 }, '超出學校範圍'),
  record(id(5), DEMO_DATE, 'present', '07:35', { distanceM: 28, accuracyM: 9 }),
  record(id(6), DEMO_DATE, 'leave', undefined, undefined, '病假'),
  record(id(7), DEMO_DATE, 'present', '07:46', { distanceM: 74, accuracyM: 21 }),
]

export const createMockSnapshot = (): Snapshot =>
  structuredClone({
    interns, settings,
    records: [...pastRecords(), ...todayRecords],
    contactLogs: [], audit: [],
    corrections: [{
      id: 'correction-sample', internId: id(2), date: DEMO_DATE, requestedStatus: 'present' as const,
      reason: '七點四十五分已到校，手機沒電，充電後才簽到。', state: 'pending' as const,
      createdAt: taipeiDate(DEMO_DATE, '08:05').toISOString(),
    }],
  })

/** 匯入示範：含新增、更新與各種錯誤列 */
export const SAMPLE_IMPORT: unknown[][] = [
  ['實習編號', '姓名', '實習班級', '就讀學校', '手機', 'Email'],
  ['T101-3', '許安琪', '101', '虛構示範大學', 900000103, 't101-3@example.com'],
  ['T202-3', '蔡明軒', '202', '虛構示範大學', '0900-000-203', 't202-3@example.com'],
  ['T102-2', '吳承翰', '201', '虛構示範大學', '0900102002', 't102-2@example.com'],
  ['T201-3', '', '201', '虛構示範大學', '0900000204', 't201-3@example.com'],
  ['T101-3', '曾雅筑', '一年一班', '虛構示範大學', '12345', 't101-4@example.com'],
]
