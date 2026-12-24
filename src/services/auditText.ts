import { STATUS_LABEL } from '../domain/attendance'
import type { AttendanceStatus, AuditEntry, Director } from '../domain/types'

export interface DirectorRow extends Director { user_id: string | null }

export interface AuditRow {
  id: number
  at: string
  actor: string | null
  action: string
  table_name: string
  intern_id: string | null
  date: string | null
  /** { 欄位: [原值, 新值] }；姓名只記為「已變更」 */
  changes: Record<string, unknown>
  reason: string | null
}

const pair = (v: unknown): [unknown, unknown] => (Array.isArray(v) ? [v[0], v[1]] : [undefined, undefined])
const label = (status: unknown) => STATUS_LABEL[(status ?? 'missing') as AttendanceStatus]

function describe({ action, table_name: table, changes }: AuditRow, directors: DirectorRow[]): string {
  if (action === 'purge') return `刪除實習資料：${changes.interns} 位實習生、${changes.records} 筆出勤紀錄`
  switch (table) {
    case 'attendance_records': {
      const [from, to] = pair(changes.status)
      if (!('status' in changes)) return '更正紀錄來源'
      return action === 'insert' && pair(changes.source)[1] === 'self' ? '已簽到' : `${label(from)}改為${label(to)}`
    }
    case 'interns': {
      if (action === 'insert') return '新增至名冊'
      if ('inactive_since' in changes) return pair(changes.inactive_since)[1] ? '停用' : '啟用'
      return `更新名冊${['name' in changes && '姓名', 'class_name' in changes && '班級'].filter(Boolean).join('與')}`
    }
    case 'day_closures': {
      if (action === 'delete') return '結案後出勤有變動，重新開啟'
      const unresolved = Number(pair(changes.unresolved)[1])
      return `結案${unresolved ? `，${unresolved} 人未簽到` : ''}`
    }
    case 'settings':
      if ('archived_at' in changes) return pair(changes.archived_at)[1] ? '封存實習資料' : '解除封存'
      if ('roster_public' in changes) return `${pair(changes.roster_public)[1] ? '開放' : '停用'}簽到頁姓名選單`
      return '更新設定'
    case 'day_messages': return '移除一則留言'
    case 'director_devices': {
      const title = directors.find((d) => d.id === changes.director)?.title ?? '主任'
      switch (action) {
        case 'issue': return `產生${title}的啟用碼`
        case 'activate': return `啟用${title}的手機`
        case 'lock': return `${title}連續輸錯 6 碼，停用該手機`
        default: return `停用${title}的手機`
      }
    }
    default: return action === 'update' && 'title' in changes ? '更改主任職稱' : '變更主任權限'
  }
}

export function toAuditEntry(row: AuditRow, directors: DirectorRow[] = []): AuditEntry {
  return {
    id: String(row.id), at: row.at,
    actor: row.actor ? directors.find((d) => d.user_id === row.actor)?.title ?? '主任' : row.table_name === 'attendance_records' || row.table_name === 'day_closures' ? '自助簽到' : '系統管理者',
    internId: row.intern_id ?? undefined, date: row.date ?? undefined, item: describe(row, directors), reason: row.reason ?? undefined,
  }
}
