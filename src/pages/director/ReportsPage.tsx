import { useState } from 'react'
import { ClassField, RangeFields, rangeError, type RangeFilter } from '../../components/RecordFilters'
import { buildRows, internshipDays, STATUS_LABEL, STATUSES, summarize } from '../../domain/attendance'
import { addDays, toDateString, toTimeString, weekday } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { StatusBadge } from '../../components/StatusBadge'
import { downloadSheet, type Cell } from '../../services/excel'
import { useApp, useData, useNow } from '../../state/AppState'

type ReportType = 'summary' | 'detail'
const PREVIEW_ROWS = 50
const SOURCE_LABEL = { self: '自助簽到', manual: '人工補登' }

export function ReportsPage() {
  const { run } = useApp()
  const data = useData()
  const now = useNow()
  const [period, setPeriod] = useState<'all' | 'week' | 'today' | 'custom'>('all')
  const [custom, setCustom] = useState({ from: data.settings.startDate, to: toDateString(now) })
  const [className, setClassName] = useState('')
  const [type, setType] = useState<ReportType>('summary')

  const today = toDateString(now)
  const monday = addDays(today, -((weekday(today) || 7) - 1))
  const days = internshipDays(data.settings)
  const periods = {
    all: { label: '全實習期間', from: days[0] ?? data.settings.startDate, to: days.at(-1) ?? data.settings.endDate },
    week: { label: '本週', from: monday, to: addDays(monday, 6) },
    today: { label: '今日', from: today, to: today },
  }
  const range: RangeFilter = { ...(period === 'custom' ? custom : periods[period]), className }

  const error = rangeError(range)
  const rows = error ? [] : buildRows(data, range.from, range.to, now)
    .filter((r) => !range.className || r.intern.className === range.className)

  const header = type === 'summary'
    ? ['班級', '姓名', '應到日數', ...STATUSES.map((s) => STATUS_LABEL[s])]
    : ['日期', '班級', '姓名', '簽到時間', '狀態', '紀錄來源']
  const body: Cell[][] = type === 'summary'
    ? summarize(rows).map(({ intern, days, counts }) => [
        intern.className, intern.name, days, ...STATUSES.map((s) => counts[s]),
      ])
    : rows.map((r) => [
        r.date, r.intern.className, r.intern.name,
        r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '',
        STATUS_LABEL[r.status], r.record ? SOURCE_LABEL[r.record.source] : '',
      ])

  /** 狀態欄位對應的顏色；人數為 0 時不上色 */
  const statusOf = (value: Cell, column: number): AttendanceStatus | undefined =>
    type === 'detail'
      ? (column === 4 ? STATUSES.find((s) => STATUS_LABEL[s] === value) : undefined)
      : value ? STATUSES[column - 3] : undefined

  function download() {
    const isTest = data.environment === 'test'
    const label = type === 'summary' ? '出勤統計' : '出勤明細'
    void run(
      () => downloadSheet(`${isTest ? '測試資料_' : ''}${label}_${range.from}_${range.to}.xlsx`, label, [
        ...(isTest ? [['測試資料，不得作為正式出勤依據']] : []), header, ...body,
      ], { headerRow: isTest ? 1 : 0, statusOf }),
      `已匯出${label}`,
    )
  }

  return (
    <div className="page">
      <fieldset className="choices">
        <legend className="sr-only">報表內容</legend>
        {([['summary', '個人統計'], ['detail', '逐日明細']] as const).map(([v, label]) => (
          <label key={v}><input type="radio" name="report" checked={type === v} onChange={() => setType(v)} /><span>{label}</span></label>
        ))}
      </fieldset>
      <div className="filters">
        <label className="field">
          <span>期間</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            {Object.entries(periods).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            <option value="custom">自訂</option>
          </select>
        </label>
        <ClassField value={className} onChange={setClassName} classes={[...new Set(data.interns.map((i) => i.className))].sort()} />
        {period === 'custom' && <RangeFields value={custom} onChange={setCustom} />}
      </div>
      {error ? <p className="error-box" role="alert">{error}</p> : body.length === 0 ? (
        <p className="empty-line">這段期間沒有可匯出的紀錄。</p>
      ) : (
        <>
          <div className="table-wrap report-preview" tabIndex={0} role="region" aria-label="報表預覽">
            <table className="data-table">
              <thead><tr>{header.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {body.slice(0, PREVIEW_ROWS).map((cells, i) => (
                  <tr key={i}>{cells.map((c, j) => {
                    const status = statusOf(c, j)
                    return <td key={j}>{status && type === 'detail' ? <StatusBadge status={status} /> : status ? <strong className={`count status-${status}`}>{c}</strong> : c}</td>
                  })}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            共 {body.length} 筆{body.length > PREVIEW_ROWS && `，預覽前 ${PREVIEW_ROWS} 筆`}
          </p>
          <button type="button" className="button primary large" onClick={download}>匯出 Excel</button>
        </>
      )}
    </div>
  )
}
