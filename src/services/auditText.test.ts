import { expect, it } from 'vitest'
import { toAuditEntry, type AuditRow } from './auditText'

const row = (table_name: string, action: string, changes: AuditRow['changes'], actor: string | null = 'u'): AuditRow =>
  ({ id: 1, at: '2027-03-24T00:00:00Z', actor, action, table_name, intern_id: null, date: null, changes, reason: null })

it.each([
  [row('attendance_records', 'insert', { status: [null, 'present'], source: [null, 'self'] }, null), '自助簽到', '已簽到'],
  [row('attendance_records', 'insert', { status: [null, 'leave'], source: [null, 'manual'] }), '人事主任', '未簽到改為請假'],
  [row('attendance_records', 'update', { status: ['present', 'absent'] }), '人事主任', '已簽到改為缺席'],
  [row('attendance_records', 'delete', { status: ['absent', null] }), '人事主任', '缺席改為未簽到'],
  [row('interns', 'insert', { name: '已變更' }), '人事主任', '新增至名冊'],
  [row('interns', 'update', { name: '已變更', class_name: ['101', '102'] }), '人事主任', '更新名冊姓名與班級'],
  [row('interns', 'update', { inactive_since: [null, '2027-03-24'] }), '人事主任', '停用'],
  [row('interns', 'update', { inactive_since: ['2027-03-24', null] }), '人事主任', '啟用'],
  [row('day_closures', 'insert', { unresolved: [null, 2] }), '人事主任', '結案，2 人未簽到'],
  [row('day_closures', 'delete', {}, null), '自助簽到', '結案後出勤有變動，重新開啟'],
  [row('settings', 'update', { archived_at: [null, 'x'], roster_public: [true, false] }), '人事主任', '封存實習資料'],
  [row('settings', 'update', { roster_public: [false, true] }), '人事主任', '開放簽到頁姓名選單'],
  [row('day_messages', 'delete', {}), '人事主任', '移除一則留言'],
  [row('directors', 'insert', {}, null), '系統管理者', '變更主任權限'],
  [row('interns', 'purge', { interns: 8, records: 60 }), '人事主任', '刪除實習資料：8 位實習生、60 筆出勤紀錄'],
])('異動紀錄轉為可讀文字 %#', (input, actor, item) => {
  expect(toAuditEntry(input)).toMatchObject({ actor, item })
})
