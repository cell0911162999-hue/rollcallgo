import { CalendarOff, CircleAlert, CircleCheck, CircleDashed, Clock3, MapPinOff, type LucideIcon } from 'lucide-react'
import { STATUS_LABEL } from '../domain/attendance'
import type { AttendanceStatus } from '../domain/types'

const ICON: Record<AttendanceStatus, LucideIcon> = {
  missing: CircleAlert,
  gps_issue: MapPinOff,
  late: Clock3,
  pending: CircleDashed,
  leave: CalendarOff,
  present: CircleCheck,
}

export function StatusBadge({ status }: { status: AttendanceStatus }) {
  const Icon = ICON[status]
  return (
    <span className={`badge status-${status}`}>
      <Icon size={15} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  )
}
