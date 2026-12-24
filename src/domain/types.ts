/** 台北時區的日期字串，格式 YYYY-MM-DD */
export type DateString = string
/** 台北時區的時間字串，格式 HH:mm */
export type TimeString = string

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
  /** 本人同意在免登入的簽到頁公開姓名與班級；未同意者由主任補登 */
  publicConsent: boolean
  /** 聯絡資料僅限主任讀取，不可出現在公開介面 */
  phone?: string
  email?: string
  /** 列入點名的起訖日（含 rosterSince，不含 inactiveSince） */
  rosterSince: DateString
  inactiveSince?: DateString
}

/** 未提供（undefined）的欄位在更新時保留原值 */
export interface InternDraft {
  code: string
  name: string
  className: string
  university?: string
  phone?: string
  email?: string
  publicConsent?: boolean
}

export interface GpsReading {
  distanceM: number
  accuracyM: number
}

/** 裝置回報的位置，可能被偽造；null 表示未取得定位 */
export type DeviceLocation = { latitude: number; longitude: number; accuracyM: number } | null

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
  /** 由新到舊 */
  audit: AuditEntry[]
  settings: Settings
}
