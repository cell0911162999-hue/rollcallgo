import { CalendarOff, CircleAlert, CircleCheck, UserX, type LucideIcon } from 'lucide-react'
import { STATUS_LABEL } from '../domain/attendance'
import type { AttendanceStatus } from '../domain/types'

/** 狀態一律以顏色、圖示與文字同時呈現 */
export const STATUS_ICON: Record<AttendanceStatus, LucideIcon> = {
  present: CircleCheck,
  missing: CircleAlert,
  leave: CalendarOff,
  absent: UserX,
}

export function StatusBadge({ status }: { status: AttendanceStatus }) {
  const Icon = STATUS_ICON[status]
  return (
    <span className={`badge status-${status}`}>
      <Icon size={15} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  )
}
