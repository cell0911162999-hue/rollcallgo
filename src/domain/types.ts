/** 台北時區的日期字串，格式 YYYY-MM-DD */
export type DateString = string
/** 台北時區的時間字串，格式 HH:mm */
export type TimeString = string

export type AppMode = 'test' | 'official'

/** 會寫入資料庫的狀態。缺席只能由主任確認，系統不會自動判定 */
export type RecordedStatus = 'present' | 'leave' | 'absent'
/** missing 由「沒有紀錄」推導，不寫入 */
export type AttendanceStatus = RecordedStatus | 'missing'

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

export interface AttendanceRecord {
  id: string
  internId: string
  date: DateString
  status: RecordedStatus
  /** 正式環境必須由伺服器產生 */
  checkInAt?: string
  /** 簽到憑證編號，由後端產生 */
  receiptCode?: string
  /** 用戶端請求編號；網路中斷後重送同一編號不會重複簽到 */
  requestId?: string
  note?: string
}

/** 主任可指定的結果；missing 代表刪除紀錄，回到未簽到 */
export type AdjustedStatus = AttendanceStatus

export interface AuditEntry {
  id: string
  at: string
  actor: string
  /** 已整理成可閱讀的說明，例如「陳柏睿 3/24 未簽到改為請假」 */
  summary: string
  reason?: string
}

export type ContactResult = 'waiting' | 'no_answer' | 'replied'

export interface ContactLog {
  internId: string
  date: DateString
  at: string
  result: ContactResult
  note?: string
}

/** 主任對某人某日的行政備註，與出勤狀態無關，不出現在公開端 */
export interface AdminNote {
  internId: string
  date: DateString
  text: string
}

/** 每日結案；結案後若再修正出勤，該日會自動重新開啟 */
export interface DayClosure {
  date: DateString
  closedAt: string
  note?: string
  /** 結案當下經主任確認知悉、但仍未簽到的人數 */
  unresolved: number
}

export interface Settings {
  schoolName: string
  startDate: DateString
  endDate: DateString
  holidays: DateString[]
  makeupDays: DateString[]
  opensAt: TimeString
  closesAt: TimeString
}

export interface Snapshot {
  interns: Intern[]
  records: AttendanceRecord[]
  contactLogs: ContactLog[]
  notes: AdminNote[]
  closures: DayClosure[]
  /** 由新到舊 */
  audit: AuditEntry[]
  settings: Settings
}
