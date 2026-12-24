import type {
  AdjustedStatus, ContactResult, DateString, InternDraft, Settings, Snapshot, TimeString,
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
  /** 時段、日期與重複與否皆由後端判定，時間取伺服器時間 */
  checkIn(request: CheckInRequest): Promise<CheckInReceipt>
}

export interface PublicInfo {
  schoolName: string
  isInternshipDay: boolean
  opensAt: TimeString
  closesAt: TimeString
  /** 全部實習日，用於旅程進度 */
  days: DateString[]
}

export interface PublicIntern {
  id: string
  /** 同班同名時才附上實習編號以供分辨 */
  label: string
}

export interface CheckInRequest {
  internId: string
  /** 同一次簽到重送時須沿用，後端據此回傳原結果而不重複寫入 */
  requestId: string
}

export interface CheckInReceipt {
  code: string
  checkedInAt: string
}

/** 主任專用，每次呼叫都由後端重新驗證登入狀態與角色 */
export interface DirectorApi {
  load(): Promise<Snapshot>
  /** 補登或調整出勤；原簽到時間保留，原因必填並寫入異動紀錄。該日若已結案會重新開啟 */
  setAttendance(internId: string, date: DateString, status: AdjustedStatus, reason: string): Promise<void>
  saveIntern(draft: InternDraft, id?: string): Promise<void>
  importInterns(drafts: InternDraft[]): Promise<void>
  setInternActive(id: string, active: boolean): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  logContact(internId: string, result: ContactResult, note: string): Promise<void>
  /** 空白即刪除備註 */
  saveNote(internId: string, date: DateString, text: string): Promise<void>
  /** 結束今日點名；仍有人未簽到時須明確確認 */
  closeDay(note: string, acknowledgeUnresolved: boolean): Promise<void>
}

/** 登入失效時拋出，畫面應回到登入頁 */
export class SessionError extends Error {}
/** 沒有收到伺服器回應：請求可能已處理也可能沒有，不可視為成功或失敗 */
export class NetworkError extends Error {
  constructor() { super('沒有收到伺服器回應') }
}

export interface RealtimeListener {
  /** 只通知有變更，不含內容；收到後以主任權限重新載入 */
  onChange(): void
  onStatus(connected: boolean): void
}

export interface Server {
  public: PublicApi
  signIn(account: string, password: string): Promise<string>
  signOut(token: string): Promise<void>
  director(token: string): DirectorApi
  /** 即時通道。正式版為 Supabase Realtime；原型只在同一分頁內模擬 */
  realtime: {
    subscribe(listener: RealtimeListener): () => void
    /** 重新連線；失敗時拋出 NetworkError */
    reconnect(): Promise<void>
  }
  /** 原型專用工具，正式版沒有這些功能 */
  demo: {
    /** 隨機產生本次示範密碼，只存在記憶體 */
    issueCredentials(): Promise<{ account: string; password: string }>
    /** 模擬另一支手機完成簽到；沒有人可簽到時回傳 null */
    remoteCheckIn(): Promise<string | null>
    /** 模擬即時連線中斷；中斷期間不會收到變更通知 */
    dropRealtime(): void
    /** drop_response：請求已處理但回應遺失 */
    network: 'ok' | 'offline' | 'drop_response'
  }
}
