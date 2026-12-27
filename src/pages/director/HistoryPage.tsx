import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { ClassLines } from '../../components/ClassLines'
import { Dialog } from '../../components/Dialog'
import { PersonRow } from '../../components/PersonRow'
import { ClassField, RangeFields, rangeError, type RangeFilter } from '../../components/RecordFilters'
import { buildRows, STATUS_LABEL, STATUSES, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toDateString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'
import { PersonSheet } from './PersonSheet'

const rowKey = (r: AttendanceRow) => `${r.intern.id}|${r.date}`

/** 平時一次看一天；使用篩選時才跨日期列出 */
export function HistoryPage() {
  const data = useData()
  const now = useNow()
  const initial: RangeFilter = { from: data.settings.startDate, to: toDateString(now), className: '' }
  const [range, setRange] = useState<RangeFilter>(initial)
  const [status, setStatus] = useState<AttendanceStatus | ''>('')
  const [name, setName] = useState('')
  const [filtering, setFiltering] = useState(false)
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const error = rangeError(range)
  const inRange = error ? [] : buildRows(data, range.from, range.to, now)
  const selected = inRange.find((r) => rowKey(r) === selectedKey)
  const rows = inRange
    .filter((r) => (!range.className || r.intern.className === range.className) && (!status || r.status === status) && r.intern.name.includes(name.trim()))
    .sort((a, b) => a.intern.className.localeCompare(b.intern.className) || a.intern.name.localeCompare(b.intern.name, 'zh-TW'))
  const dates = [...new Set(rows.map((r) => r.date))].sort().reverse()
  const day = picked && dates.includes(picked) ? picked : dates[0]
  const at = day ? dates.indexOf(day) : -1

  function clear() {
    setRange(initial)
    setStatus('')
    setName('')
    setFiltering(false)
    setOpen(false)
  }

  const people = (date: string) => (
    <ClassLines items={rows.filter((r) => r.date === date)} classOf={(r) => r.intern.className} keyOf={rowKey}>
      {(r) => <PersonRow row={r} onSelect={() => setSelectedKey(rowKey(r))} />}
    </ClassLines>
  )

  return (
    <div className="page">
      <div className="day-bar">
        {filtering ? <p aria-live="polite">符合 {rows.length} 筆</p> : day && (
          <>
            <button type="button" className="icon-button" aria-label="前一個實習日" disabled={at === dates.length - 1} onClick={() => setPicked(dates[at + 1] ?? null)}><ChevronLeft size={20} aria-hidden /></button>
            <select aria-label="日期" value={day} onChange={(e) => setPicked(e.target.value)}>
              {dates.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
            </select>
            <button type="button" className="icon-button" aria-label="後一個實習日" disabled={at === 0} onClick={() => setPicked(dates[at - 1] ?? null)}><ChevronRight size={20} aria-hidden /></button>
          </>
        )}
        {filtering && <button type="button" className="button" onClick={clear}>清除</button>}
        <button type="button" className="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>篩選</button>
      </div>
      {error ? <p className="error-box" role="alert">{error}</p> : rows.length === 0 && <p className="empty-line">沒有符合的紀錄</p>}
      {filtering ? dates.map((date) => (
        <section key={date} className="list-group"><h2>{formatShortDate(date)}</h2>{people(date)}</section>
      )) : day && people(day)}

      {open && (
        <Dialog title="篩選" onClose={() => { setOpen(false); setFiltering(true) }} dismissable>
          <div className="dialog-body filters">
            <RangeFields value={range} onChange={(dates) => setRange({ ...range, ...dates })} />
            <ClassField value={range.className} onChange={(className) => setRange({ ...range, className })} classes={[...new Set(data.interns.map((i) => i.className))].sort()} />
            <label className="field">
              <span>狀態</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus | '')}>
                <option value="">全部狀態</option>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </label>
            <label className="field grow"><span>姓名</span><input type="search" value={name} onChange={(e) => setName(e.target.value)} /></label>
            {error && <p className="error-box grow" role="alert">{error}</p>}
          </div>
          <footer className="dialog-footer">
            <button type="button" className="button" onClick={clear}>清除</button>
            <button type="button" className="button primary" disabled={!!error} onClick={() => { setOpen(false); setFiltering(true) }}>顯示 {rows.length} 筆</button>
          </footer>
        </Dialog>
      )}
      {selected && <PersonSheet key={selectedKey} row={selected} onClose={() => setSelectedKey(null)} />}
    </div>
  )
}
