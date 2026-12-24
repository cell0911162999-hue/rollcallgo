import { useState } from 'react'
import { rangeError, RecordFilters, type RangeFilter } from '../../components/RecordFilters'
import { buildRows, internshipDays, STATUS_LABEL, STATUSES, summarize } from '../../domain/attendance'
import { addDays, toDateString, toTimeString, weekday } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { StatusBadge } from '../../components/StatusBadge'
import { downloadSheet, type Cell } from '../../services/excel'
import { useApp, useData, useNow } from '../../state/AppState'

type ReportType = 'summary' | 'detail'
const PREVIEW_ROWS = 10
const SOURCE_LABEL = { self: '自助簽到', manual: '人工補登' }

export function ReportsPage() {
  const { run } = useApp()
  const data = useData()
  const now = useNow()
  const [range, setRange] = useState<RangeFilter>({ from: data.settings.startDate, to: toDateString(now), className: '' })
  const [type, setType] = useState<ReportType>('summary')

  const today = toDateString(now)
  const monday = addDays(today, -((weekday(today) || 7) - 1))
  const days = internshipDays(data.settings)
  const presets: [string, string, string][] = [
    ['今日', today, today],
    ['本週', monday, addDays(monday, 6)],
    ['全實習期間', days[0] ?? data.settings.startDate, days.at(-1) ?? data.settings.endDate],
  ]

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
      <div className="presets" role="group" aria-label="快速選擇期間">
        {presets.map(([label, from, to]) => (
          <button
            key={label} type="button" className="button secondary" aria-pressed={range.from === from && range.to === to}
            onClick={() => setRange({ ...range, from, to })}
          >{label}</button>
        ))}
      </div>
      <div className="filters">
        <RecordFilters value={range} onChange={setRange} classes={[...new Set(data.interns.map((i) => i.className))].sort()} />
      </div>
      {error ? <p className="error-box" role="alert">{error}</p> : body.length === 0 ? (
        <p className="empty-line">這段期間沒有可匯出的紀錄。</p>
      ) : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="報表預覽">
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
