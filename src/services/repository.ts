import type { AttendanceRecord, GpsResult, InternDraft, Session, Settings, Snapshot } from '../domain/types'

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
  saveIntern(draft: InternDraft, id?: string): Promise<void>
  importInterns(drafts: InternDraft[]): Promise<void>
  setInternActive(id: string, active: boolean): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  logContact(internId: string): Promise<void>
}
