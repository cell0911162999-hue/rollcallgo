import type {
  AdjustedStatus, AppMode, DateString, InternDraft, Settings, Snapshot,
} from '../domain/types'
import type { FlowerId, StageId } from '../domain/garden'
import type { MoodScore } from '../domain/mood'

/**
 * 免登入端可取得的全部內容。除了這裡列出的欄位，不得增加任何名冊或出勤資料。
 * 正式版由後端函式提供，匿名使用者沒有任何資料表權限。
 */
export interface PublicApi {
  getInfo(): Promise<PublicInfo>
  /** 只含目前啟用者。主任停用姓名選單或實習結束後為空 */
  listInterns(className: string): Promise<PublicIntern[]>
  /** 日期與重複與否皆由後端判定，時間取伺服器時間 */
  checkIn(request: CheckInRequest): Promise<CheckInReceipt>
  /** 簽到後選填。以簽到的請求編號為憑，每日一次；重送不會重複計算 */
  sendMood(requestId: string, score: MoodScore): Promise<void>
  /** 簽到後選填。回傳當日全部留言，不含作者 */
  sendMessage(requestId: string, body: string): Promise<string[]>
  /** 自己的花與共同花園，以今天簽到的請求編號為憑。同一天重複呼叫不會多澆水；未啟用時為 null */
  gardenToday(requestId: string): Promise<MyGarden | null>
  /** 種下後不能更換。重送同一花種會回傳原結果 */
  gardenPlant(requestId: string, flower: FlowerId): Promise<MyGarden>
  gardenSnapshot(credential: { requestId: string } | { readToken: string }, signal?: AbortSignal): Promise<SharedGarden>
  /** 紀念圖所需資料，最後一個實習日起提供 */
  gardenFinal(readToken: string): Promise<FinalGarden>
}

/** 共同花園的全部公開內容。景觀由 gardenOn 依行事曆決定，不得加入人數、時間或個人進度 */
export interface SharedGarden {
  /** 累積 3 人以上才一起更新；人數不足時為空，畫面改用混合花種 */
  species: FlowerId[]
  /** 全體澆水是否達到里程碑，只計算到前一天 */
  watered: boolean
  exportable: boolean
  /** 實習已結束，不會再加入新花 */
  final: boolean
}

export interface MyGarden {
  /** 尚未選種時為 null */
  flower: FlowerId | null
  stage: StageId | null
  /** 這次呼叫是否剛澆水，用於決定是否播放動畫 */
  watered: boolean
  garden: SharedGarden
  /** 只能看共同花園的憑證，不能用來選種、簽到或查看個人進度 */
  readToken: string
}

export interface FinalGarden {
  environment: AppMode
  schoolName: string
  days: DateString[]
  garden: SharedGarden
}

export interface PublicInfo {
  environment: AppMode
  schoolName: string
  isInternshipDay: boolean
  /** 全部實習日，用於旅程進度 */
  days: DateString[]
  /** 有人可簽到的班級。姓名選單停用或實習結束後為空 */
  classes: string[]
}

export interface PublicIntern {
  id: string
  name: string
}

export interface CheckInRequest {
  internId: string
  /** 同一次簽到重送時須沿用，後端據此回傳原結果而不重複寫入 */
  requestId: string
}

export interface CheckInReceipt {
  checkedInAt: string
}

/** 主任專用，每次呼叫都由後端重新驗證登入狀態與角色 */
export interface DirectorApi {
  load(): Promise<Snapshot>
  /** 補登或調整出勤；原簽到時間保留，原因須取自 REASONS，並寫入異動紀錄。該日若已結案會重新開啟 */
  setAttendance(internId: string, date: DateString, status: AdjustedStatus, reason: string): Promise<void>
  saveIntern(draft: InternDraft, id?: string): Promise<void>
  /** 已在名冊中的同班同名者會略過；回傳實際新增人數 */
  importInterns(drafts: InternDraft[]): Promise<number>
  /** 移除不當留言；稽核不保留內容 */
  removeMessage(id: string): Promise<void>
  setInternActive(id: string, active: boolean): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  /** 更改共用密碼，並登出其他裝置 */
  changePassword(password: string): Promise<void>
  /** 結束今日點名；仍有人未簽到時須明確確認 */
  closeDay(acknowledgeUnresolved: boolean): Promise<void>
  /** 開放或停用簽到頁的姓名選單 */
  setRosterPublic(value: boolean): Promise<void>
  /** 開啟或關閉實習花園。關閉後保留已種下的花 */
  setGardenEnabled(value: boolean): Promise<void>
  /** 實習結束後才能封存。封存後資料唯讀，可解除 */
  setArchived(value: boolean): Promise<void>
  /** 封存後才能刪除名冊與出勤紀錄，無法復原。confirmation 須為 DELETE_PHRASE */
  deleteInternshipData(backupConfirmed: boolean, confirmation: string): Promise<void>
}

export const DELETE_PHRASE = '確認刪除'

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
  /** 所有主任共用一組密碼 */
  signIn(password: string): Promise<string>
  signOut(token: string): Promise<void>
  director(token: string): DirectorApi
  /** 即時通道。正式版為 Supabase Realtime；原型只在同一分頁內模擬 */
  realtime: {
    subscribe(listener: RealtimeListener): () => void
    /** 重新連線；失敗時拋出 NetworkError */
    reconnect(): Promise<void>
  }
  /** 原型專用工具，連線版沒有 */
  demo?: Demo
}

/** 連線版的主任端，登入時才載入 */
export interface DirectorBackend extends Pick<Server, 'realtime' | 'signIn'> {
  api: DirectorApi
  signOut(): Promise<void>
}

export interface Demo {
  /** 換到指定日期的示範時刻；未指定時還原 */
  goTo(date?: DateString): void
  /** 示範匯入用的虛構名冊 */
  sampleImport: unknown[][]
  /** 隨機產生本次示範密碼，只存在記憶體 */
  issuePassword(): string
  /** 模擬另一支手機完成簽到；沒有人可簽到時回傳 null */
  remoteCheckIn(): Promise<string | null>
  /** 模擬即時連線中斷；中斷期間不會收到變更通知 */
  dropRealtime(): void
  /** drop_response：請求已處理但回應遺失 */
  network: 'ok' | 'offline' | 'drop_response'
}
