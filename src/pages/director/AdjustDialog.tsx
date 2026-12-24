import { Dialog } from '../../components/Dialog'
import { StatusReasonForm } from '../../components/StatusReasonForm'
import { StatusBadge } from '../../components/StatusBadge'
import { ADJUSTABLE, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toTimeString } from '../../domain/time'
import { useApp } from '../../state/AppState'

export function AdjustDialog({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { api, run } = useApp()
  const { intern, date, record } = row
  const manual = row.status === 'missing' || row.status === 'pending'
  return (
    <Dialog title={`${manual ? '補登' : '調整'} ${intern.name} 的出勤`} onClose={onClose}>
      <div className="adjust-current">
        <p>{intern.className} 班，{formatShortDate(date)}</p>
        <StatusBadge status={row.status} />
        {record?.checkInAt && <p>{toTimeString(new Date(record.checkInAt))} 簽到</p>}
        {record?.gps && <p>距離 {record.gps.distanceM} 公尺，精確度 ±{record.gps.accuracyM} 公尺</p>}
      </div>
      <StatusReasonForm
        options={ADJUSTABLE.filter((s) => s !== row.status && !(manual && s === 'missing'))}
        legend={manual ? '登記為' : '改為'} submitLabel={manual ? '儲存補登' : '儲存調整'} onClose={onClose}
        hint={record?.checkInAt
          ? '原簽到時間與定位數據會保留；改為未簽到則會移除該日紀錄。所有調整都會列入異動紀錄。'
          : '補登不會產生簽到時間，並會列入異動紀錄。'}
        onSubmit={(status, reason) =>
          run(() => api.setAttendance(intern.id, date, status, reason), `已將${intern.name}改為${STATUS_LABEL[status]}`)}
      />
    </Dialog>
  )
}
