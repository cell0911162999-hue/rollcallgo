import { useState } from 'react'
import { rangeError, RecordFilters, type RangeFilter } from '../../components/RecordFilters'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, STATUS_LABEL, STATUS_PRIORITY } from '../../domain/attendance'
import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'

export function HistoryPage() {
  const data = useData()
  const now = useNow()
  const [range, setRange] = useState<RangeFilter>({ from: data.settings.startDate, to: toDateString(now), className: '' })
  const [status, setStatus] = useState<AttendanceStatus | ''>('')
  const [name, setName] = useState('')

  const error = rangeError(range)
  const rows = error ? [] : buildRows(data, range.from, range.to, now)
    .filter((r) =>
      (!range.className || r.intern.className === range.className) &&
      (!status || r.status === status) && r.intern.name.includes(name.trim()))
    .sort((a, b) => b.date.localeCompare(a.date) || a.intern.code.localeCompare(b.intern.code))

  return (
    <div className="page">
      <header className="page-header"><div><h1>歷史出勤紀錄</h1><p aria-live="polite">{rows.length} 筆模擬紀錄</p></div></header>
      <div className="filters">
        <RecordFilters value={range} onChange={setRange} classes={[...new Set(data.interns.map((i) => i.className))].sort()} />
        <label className="field">
          <span>狀態</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus | '')}>
            <option value="">全部狀態</option>
            {STATUS_PRIORITY.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        <label className="field grow"><span>姓名</span><input type="search" value={name} onChange={(e) => setName(e.target.value)} /></label>
      </div>
      {error ? <p className="error-box" role="alert">{error}</p> : rows.length === 0 ? (
        <p className="empty-line">這個條件下沒有紀錄。請放寬日期或狀態。</p>
      ) : (
        <table className="data-table stack">
          <thead><tr><th>日期</th><th>班級</th><th>姓名</th><th>簽到時間</th><th>狀態</th><th>定位</th><th>備註</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.intern.id}-${r.date}`}>
                <td data-label="日期">{formatShortDate(r.date)}</td>
                <td data-label="班級"><strong>{r.intern.className}</strong></td>
                <td data-label="姓名">{r.intern.name}</td>
                <td data-label="簽到時間">{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '--:--'}</td>
                <td data-label="狀態"><StatusBadge status={r.status} /></td>
                <td data-label="定位">{r.record?.gps ? `${r.record.gps.distanceM} 公尺（±${r.record.gps.accuracyM}）` : '無'}</td>
                <td data-label="備註">{r.record?.note || '無'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
