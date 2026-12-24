/** 台北時區的日期字串，格式 YYYY-MM-DD */
export type DateString = string
/** 台北時區的時間字串，格式 HH:mm */
export type TimeString = string

export type Role = 'intern' | 'director'
export type AppMode = 'test' | 'official'

/** 會寫入資料庫的狀態 */
export type RecordedStatus = 'present' | 'late' | 'leave' | 'gps_issue'
/** 畫面呈現用狀態：missing 與 pending 由「沒有紀錄」加上時間推導，不寫入 */
export type AttendanceStatus = RecordedStatus | 'missing' | 'pending'

export interface Intern {
  id: string
  code: string
  name: string
  className: string
  university: string
  /** 聯絡資料僅限主任讀取；實習生端取得的資料不含這兩欄 */
  phone?: string
  email?: string
  /** 列入點名的起訖日（含 rosterSince，不含 inactiveSince） */
  rosterSince: DateString
  inactiveSince?: DateString
}

export type InternDraft = Pick<
  Intern,
  'code' | 'name' | 'className' | 'university' | 'phone' | 'email'
>

export interface GpsReading {
  distanceM: number
  accuracyM: number
}

export type GpsResult =
  | { kind: 'reading'; reading: GpsReading }
  | { kind: 'denied' }

export interface AttendanceRecord {
  id: string
  internId: string
  date: DateString
  status: RecordedStatus
  /** 正式環境必須由伺服器產生 */
  checkInAt?: string
  gps?: GpsReading
  note?: string
}

/** 主任可指定的結果；missing 代表刪除紀錄，回到未簽到 */
export type AdjustedStatus = 'present' | 'late' | 'leave' | 'missing'
export type RequestedStatus = 'present' | 'late' | 'leave'

export interface CorrectionRequest {
  id: string
  internId: string
  date: DateString
  requestedStatus: RequestedStatus
  reason: string
  state: 'pending' | 'approved' | 'rejected'
  createdAt: string
  reviewNote?: string
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  /** 已整理成可閱讀的說明，例如「陳柏睿 3/24 未簽到改為請假」 */
  summary: string
  reason?: string
}

export interface ContactLog {
  internId: string
  date: DateString
  at: string
}

export interface Settings {
  schoolName: string
  startDate: DateString
  endDate: DateString
  holidays: DateString[]
  makeupDays: DateString[]
  opensAt: TimeString
  onTimeUntil: TimeString
  closesAt: TimeString
  latitude: number
  longitude: number
  radiusM: number
  maxAccuracyM: number
}

export interface Snapshot {
  interns: Intern[]
  records: AttendanceRecord[]
  contactLogs: ContactLog[]
  corrections: CorrectionRequest[]
  /** 由新到舊；實習生端永遠為空 */
  audit: AuditEntry[]
  settings: Settings
}

export type Session = { role: 'director' } | { role: 'intern'; internId: string }
