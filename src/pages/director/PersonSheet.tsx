import { RotateCcw, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AuditList } from '../../components/AuditList'
import { Dialog } from '../../components/Dialog'
import { STATUS_ICON, StatusBadge } from '../../components/StatusBadge'
import { StatusReasonForm } from '../../components/StatusReasonForm'
import { STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toTimeString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'

const ACTIONS: { status: AttendanceStatus; label: string; icon: LucideIcon }[] = [
  { status: 'present', label: '人工補登', icon: STATUS_ICON.present },
  { status: 'leave', label: '登記請假', icon: STATUS_ICON.leave },
  { status: 'absent', label: '確認缺席', icon: STATUS_ICON.absent },
  { status: 'missing', label: '改回未簽到', icon: RotateCcw },
]

/** 單一實習生的出勤操作。row 由父層以最新資料傳入 */
export function PersonSheet({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { api, run } = useApp()
  const { audit, retention } = useData()
  const { intern, date, record, status } = row
  const [view, setView] = useState<AttendanceStatus | null>(null)
  const [changed, setChanged] = useState(false)
  const openedStatus = useRef(status)

  // 操作途中對方剛好完成簽到：退回主畫面，避免主任依舊狀態覆寫
  useEffect(() => {
    if (openedStatus.current === status) return
    openedStatus.current = status
    setChanged(true)
    setView(null)
  }, [status])

  const action = ACTIONS.find((a) => a.status === view)
  const history = audit.filter((a) => a.internId === intern.id && a.date === date)

  return (
    <Dialog title={action ? `${intern.name}：${action.label}` : intern.name} onClose={onClose} dismissable={!action}>
      <div className="sheet-current">
        <StatusBadge status={status} />
        <span>{intern.className} 班 · {formatShortDate(date)}{record?.checkInAt ? ` · ${toTimeString(new Date(record.checkInAt))}` : status === 'present' && ' · 補登'}</span>
      </div>
      {changed && <p className="sheet-notice" role="status">狀態剛更新為「{STATUS_LABEL[status]}」，請確認後再操作。</p>}

      {action ? (
        <StatusReasonForm
          key={action.status} status={action.status} submitLabel={`確認${action.label.replace('確認', '')}`} onBack={() => setView(null)}
          onSubmit={async (reason) => {
            openedStatus.current = action.status
            const ok = await run(() => api.setAttendance(intern.id, date, action.status, reason), `${intern.name}已改為${STATUS_LABEL[action.status]}`)
            if (ok) onClose()
            else openedStatus.current = status
            return ok
          }}
        />
      ) : (
        <div className="dialog-body">
          {retention.archivedAt ? <p className="hint">資料已封存，僅供查閱。</p> : (
            <div className="sheet-actions" role="group" aria-label="出勤登記">
              {ACTIONS.filter((a) => a.status !== status).map(({ status: s, label, icon: Icon }) => (
                <button key={s} type="button" className={`status-${s}`} onClick={() => { setChanged(false); setView(s) }}><Icon size={20} aria-hidden />{label}</button>
              ))}
            </div>
          )}
          {history.length > 0 && (
            <details className="disclosure">
              <summary>修改紀錄（{history.length}）</summary>
              <AuditList entries={history} />
            </details>
          )}
        </div>
      )}
    </Dialog>
  )
}
