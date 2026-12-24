import { Dialog } from '../../components/Dialog'
import { StatusReasonForm } from '../../components/StatusReasonForm'
import { STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate } from '../../domain/time'
import type { RequestedStatus } from '../../domain/types'
import { useApp } from '../../state/AppState'

const OPTIONS: RequestedStatus[] = ['present', 'late', 'leave']

export function CorrectionDialog({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { repository, run } = useApp()
  return (
    <Dialog title={`申請更正 ${formatShortDate(row.date)}`} onClose={onClose}>
      <p className="adjust-current">目前紀錄為{STATUS_LABEL[row.status]}</p>
      <StatusReasonForm
        options={OPTIONS.filter((s) => s !== row.status)}
        legend="更正為" submitLabel="送出申請" onClose={onClose}
        hint="人事主任核准後才會更正。原型請勿填寫真實健康或家庭資訊。"
        onSubmit={(status, reason) =>
          run(() => repository.submitCorrection(row.intern.id, row.date, status, reason), '已送出申請，待人事主任審核')}
      />
    </Dialog>
  )
}
