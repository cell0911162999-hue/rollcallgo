import { Dialog } from '../../components/Dialog'
import { StatusReasonForm } from '../../components/StatusReasonForm'
import { StatusBadge } from '../../components/StatusBadge'
import { ADJUSTABLE, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toTimeString } from '../../domain/time'
import { useApp } from '../../state/AppState'

export function AdjustDialog({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { repository, run } = useApp()
  const { intern, date, record } = row
  return (
    <Dialog title={`調整 ${intern.name} 的出勤`} onClose={onClose}>
      <div className="adjust-current">
        <p>{intern.className} 班，{formatShortDate(date)}</p>
        <StatusBadge status={row.status} />
        {record?.checkInAt && <p>{toTimeString(new Date(record.checkInAt))} 簽到</p>}
        {record?.gps && <p>距離 {record.gps.distanceM} 公尺，精確度 ±{record.gps.accuracyM} 公尺</p>}
      </div>
      <StatusReasonForm
        options={ADJUSTABLE.filter((s) => s !== row.status)}
        legend="改為" submitLabel="儲存調整" onClose={onClose}
        hint={record?.checkInAt
          ? '原簽到時間與定位數據會保留；改為未簽到則會移除該日紀錄。所有調整都會列入異動紀錄。'
          : '所有調整都會列入異動紀錄。'}
        onSubmit={(status, reason) =>
          run(() => repository.setAttendance(intern.id, date, status, reason), `已將${intern.name}改為${STATUS_LABEL[status]}`)}
      />
    </Dialog>
  )
}
