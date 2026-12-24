import type {
  AdjustedStatus, DateString, DeviceLocation, InternDraft, Settings, Snapshot, TimeString,
} from '../domain/types'

/**
 * 免登入端可取得的全部內容。除了這裡列出的欄位，不得增加任何名冊、聯絡或出勤資料。
 * 正式版由後端函式提供，匿名使用者沒有任何資料表權限。
 */
export interface PublicApi {
  getInfo(): Promise<PublicInfo>
  listClasses(): Promise<string[]>
  /** 只含同意公開且目前列入點名者 */
  listInterns(className: string): Promise<PublicIntern[]>
  /** 時段、日期、定位與重複與否皆由後端判定，時間取伺服器時間 */
  checkIn(internId: string, location: DeviceLocation): Promise<CheckInReceipt>
}

export interface PublicInfo {
  schoolName: string
  isInternshipDay: boolean
  opensAt: TimeString
  onTimeUntil: TimeString
  closesAt: TimeString
}

export interface PublicIntern {
  id: string
  /** 同班同名時才附上實習編號以供分辨 */
  label: string
}

/** 只回傳本次簽到的結果，不含距離等可用來試探定位範圍的資訊 */
export interface CheckInReceipt {
  status: 'present' | 'late' | 'gps_issue'
  checkedInAt: string
}

/** 主任專用，每次呼叫都由後端重新驗證登入狀態與角色 */
export interface DirectorApi {
  load(): Promise<Snapshot>
  /** 補登或調整出勤；原簽到時間與定位數據保留，原因必填並寫入異動紀錄 */
  setAttendance(internId: string, date: DateString, status: AdjustedStatus, reason: string): Promise<void>
  saveIntern(draft: InternDraft, id?: string): Promise<void>
  importInterns(drafts: InternDraft[]): Promise<void>
  setInternActive(id: string, active: boolean): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  logContact(internId: string): Promise<void>
}

/** 登入失效時拋出，畫面應回到登入頁 */
export class SessionError extends Error {}

export interface Server {
  public: PublicApi
  signIn(account: string, password: string): Promise<string>
  signOut(token: string): Promise<void>
  director(token: string): DirectorApi
  /** 原型專用：隨機產生本次示範密碼，只存在記憶體。正式版沒有這個功能 */
  issueDemoCredentials(): Promise<{ account: string; password: string }>
}
