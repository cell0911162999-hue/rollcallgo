import { useState } from 'react'
import { PersonRow } from '../../components/PersonRow'
import { rangeError, RecordFilters, type RangeFilter } from '../../components/RecordFilters'
import { buildRows, STATUS_LABEL, STATUSES, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toDateString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'
import { PersonSheet } from './PersonSheet'

const rowKey = (r: AttendanceRow) => `${r.intern.id}|${r.date}`

export function HistoryPage() {
  const data = useData()
  const now = useNow()
  const [range, setRange] = useState<RangeFilter>({ from: data.settings.startDate, to: toDateString(now), className: '' })
  const [status, setStatus] = useState<AttendanceStatus | ''>('')
  const [name, setName] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const error = rangeError(range)
  const inRange = error ? [] : buildRows(data, range.from, range.to, now)
  const selected = inRange.find((r) => rowKey(r) === selectedKey)
  const rows = inRange
    .filter((r) => (!range.className || r.intern.className === range.className) && (!status || r.status === status) && r.intern.name.includes(name.trim()))
    .sort((a, b) => a.intern.className.localeCompare(b.intern.className) || a.intern.name.localeCompare(b.intern.name, 'zh-TW'))
  const dates = [...new Set(rows.map((r) => r.date))].sort().reverse()

  return (
    <div className="page">
      <details className="disclosure">
        <summary>篩選<span aria-live="polite">{rows.length} 筆</span></summary>
        <div className="filters">
          <RecordFilters value={range} onChange={setRange} classes={[...new Set(data.interns.map((i) => i.className))].sort()} />
          <label className="field">
            <span>狀態</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus | '')}>
              <option value="">全部狀態</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </label>
          <label className="field grow"><span>姓名</span><input type="search" value={name} onChange={(e) => setName(e.target.value)} /></label>
        </div>
      </details>
      {error ? <p className="error-box" role="alert">{error}</p> : rows.length === 0 && <p className="empty-line">沒有符合的紀錄</p>}
      {dates.map((date) => (
        <section key={date} className="list-group">
          <h2>{formatShortDate(date)}</h2>
          <ul>
            {rows.filter((r) => r.date === date).map((r) => (
              <li key={rowKey(r)}><PersonRow row={r} showClass onSelect={() => setSelectedKey(rowKey(r))} /></li>
            ))}
          </ul>
        </section>
      ))}
      {selected && <PersonSheet key={selectedKey} row={selected} onClose={() => setSelectedKey(null)} />}
    </div>
  )
}
