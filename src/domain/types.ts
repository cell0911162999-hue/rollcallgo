/** 台北時區的日期字串，格式 YYYY-MM-DD */
export type DateString = string
/** 台北時區的時間字串，格式 HH:mm */
export type TimeString = string

export type AppMode = 'test' | 'official'

/** 會寫入資料庫的狀態。缺席只能由主任確認，系統不會自動判定 */
export type RecordedStatus = 'present' | 'leave' | 'absent'
/** missing 由「沒有紀錄」推導，不寫入 */
export type AttendanceStatus = RecordedStatus | 'missing'

/** 名冊只有這些欄位。不得加入聯絡方式、學號、學校或其他個人資料 */
export interface Intern {
  /** 系統產生的內部識別碼，不含任何個人資訊 */
  id: string
  name: string
  className: string
  /** 啟用狀態以起訖日表示（含 activeFrom，不含 inactiveSince），過去日期的應到人數才會正確 */
  activeFrom: DateString
  inactiveSince?: DateString
}

export interface InternDraft {
  name: string
  className: string
}

export interface AttendanceRecord {
  /** 自助簽到時沿用請求編號，中斷後重送不會重複簽到 */
  id: string
  internId: string
  date: DateString
  status: RecordedStatus
  /** 只有自助簽到才有，正式環境必須由伺服器產生 */
  checkInAt?: string
  source: 'self' | 'manual'
  createdAt: string
  updatedAt: string
}

/** 主任可指定的結果；missing 代表刪除紀錄，回到未簽到 */
export type AdjustedStatus = AttendanceStatus

/** 不存姓名，只存內部識別碼。名冊刪除後，這些紀錄即無法對應到個人 */
export interface AuditEntry {
  id: string
  at: string
  actor: string
  internId?: string
  /** 被修改的出勤日期 */
  date?: DateString
  /** 修改項目，例如「未簽到改為請假」 */
  item: string
  reason?: string
}

/** 每日結案；結案後該日出勤有變動，會自動重新開啟 */
export interface DayClosure {
  date: DateString
  closedAt: string
  /** 結案當下經主任確認知悉、但仍未簽到的人數 */
  unresolved: number
}

export interface Settings {
  schoolName: string
  startDate: DateString
  endDate: DateString
  holidays: DateString[]
  makeupDays: DateString[]
}

export interface Retention {
  /** 是否在簽到頁提供姓名選單。實習結束後不論設定為何都不提供 */
  rosterPublic: boolean
  /** 封存後出勤、名冊與設定皆為唯讀 */
  archivedAt?: string
}

/** 今日心情與打氣留言。皆不含作者，主任也無法得知個人的選擇 */
export interface Pulse {
  date: DateString
  responses: number
  /** 1 到 5；回覆人數不足時為 null，以免看出個人的選擇 */
  average: number | null
  messages: { id: string; body: string }[]
}

/** 主任身分以職稱表示，不含姓名與聯絡方式 */
export interface Director {
  id: string
  title: string
  /** 已綁定的裝置數 */
  devices: number
  self: boolean
}

export interface Snapshot {
  directors: Director[]
  /** 資料庫所屬環境。測試與正式為兩個獨立專案 */
  environment: AppMode
  interns: Intern[]
  records: AttendanceRecord[]
  closures: DayClosure[]
  /** 由新到舊 */
  audit: AuditEntry[]
  settings: Settings
  retention: Retention
  pulse: Pulse
}
