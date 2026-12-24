import type {
  AdjustedStatus, AttendanceRecord, DateString, GpsResult, InternDraft, RequestedStatus, Session, Settings, Snapshot,
} from '../domain/types'

/**
 * 資料存取介面。畫面只依賴此介面，後續以 Supabase 版本取代 mockRepository。
 *
 * 正式實作的要求（見 docs/backend-plan.md）：
 * - 所有寫入走伺服器端函式，由伺服器判斷權限、產生時間並寫入稽核紀錄。
 * - load 的欄位與資料列限制由 RLS 執行，不能只靠前端過濾。
 */
export interface Repository {
  load(session: Session): Promise<Snapshot>
  /** 回傳由資料端判定的紀錄，前端不得自行決定狀態或時間 */
  checkIn(internId: string, gps: GpsResult): Promise<AttendanceRecord>
  /** 主任調整出勤，原簽到時間與定位數據保留；原因必填並寫入異動紀錄 */
  setAttendance(internId: string, date: DateString, status: AdjustedStatus, reason: string): Promise<void>
  submitCorrection(internId: string, date: DateString, status: RequestedStatus, reason: string): Promise<void>
  /** 退回時 note 必填 */
  reviewCorrection(id: string, approve: boolean, note: string): Promise<void>
  saveIntern(draft: InternDraft, id?: string): Promise<void>
  importInterns(drafts: InternDraft[]): Promise<void>
  setInternActive(id: string, active: boolean): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  logContact(internId: string): Promise<void>
}
