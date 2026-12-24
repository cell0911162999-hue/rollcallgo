import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, countStatus, STATUS_LABEL } from '../../domain/attendance'
import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import { useData, useNow } from '../../state/AppState'

export function MyRecordsPage() {
  const data = useData()
  const now = useNow()
  const today = toDateString(now)
  const from = data.settings.makeupDays.reduce((a, b) => (b < a ? b : a), data.settings.startDate)
  const rows = buildRows(data, from, today, now).reverse()
  return (
    <div className="page narrow">
      <header className="page-header"><h1>我的紀錄</h1></header>
      <dl className="tally">
        {(['present', 'late', 'missing', 'leave', 'gps_issue'] as const).map((s) => (
          <div key={s}><dt>{STATUS_LABEL[s]}</dt><dd>{countStatus(rows, s)}<small>日</small></dd></div>
        ))}
      </dl>
      {rows.length === 0 ? <p className="empty-line">還沒有出勤紀錄。實習開始後會顯示在這裡。</p> : (
        <ul className="record-list">
          {rows.map((r) => (
            <li key={r.date}>
              <span className="record-date">{formatShortDate(r.date)}</span>
              <span className="record-time">{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '--:--'}</span>
              <StatusBadge status={r.status} />
              {r.record?.note && <span className="record-note">{r.record.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
