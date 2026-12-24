import { STATUS_LABEL, type AttendanceRow } from '../domain/attendance'
import { toTimeString } from '../domain/time'
import { STATUS_ICON } from './StatusBadge'

/** 一人一列，點選後開啟操作面板 */
export function PersonRow({ row, showClass, onSelect }: { row: AttendanceRow; showClass?: boolean; onSelect(): void }) {
  const { intern, status, record } = row
  const Icon = STATUS_ICON[status]
  return (
    <button type="button" className={`person status-${status}`} aria-haspopup="dialog" onClick={onSelect}>
      <span className="person-name">{showClass && <small>{intern.className}</small>}{intern.name}</span>
      <span className="person-status">
        <Icon size={16} aria-hidden />
        {status !== 'present' ? STATUS_LABEL[status] : (
          <><span className="sr-only">已簽到 </span>{record?.checkInAt ? toTimeString(new Date(record.checkInAt)) : '補登'}</>
        )}
      </span>
    </button>
  )
}
