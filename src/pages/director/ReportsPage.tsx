import { Download } from 'lucide-react'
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
    ? ['班級', '姓名', '實習編號', '應到日數', ...STATUSES.map((s) => STATUS_LABEL[s])]
    : ['日期', '班級', '姓名', '實習編號', '簽到時間', '狀態', '憑證編號', '備註']
  const body: Cell[][] = type === 'summary'
    ? summarize(rows).map(({ intern, days, counts }) => [
        intern.className, intern.name, intern.code, days, ...STATUSES.map((s) => counts[s]),
      ])
    : rows.map((r) => [
        r.date, r.intern.className, r.intern.name, r.intern.code,
        r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '',
        STATUS_LABEL[r.status], r.record?.receiptCode ?? '', r.record?.note ?? '',
      ])

  /** 狀態欄位對應的顏色；人數為 0 時不上色 */
  const statusOf = (value: Cell, column: number): AttendanceStatus | undefined =>
    type === 'detail'
      ? (column === 5 ? STATUSES.find((s) => STATUS_LABEL[s] === value) : undefined)
      : value ? STATUSES[column - 4] : undefined

  function download() {
    const label = type === 'summary' ? '出勤統計' : '出勤明細'
    void run(
      () => downloadSheet(`測試資料_${label}_${range.from}_${range.to}.xlsx`, label, [
        ['測試資料：人員與紀錄皆為虛構，不得作為正式出勤依據'], header, ...body,
      ], { headerRow: 1, statusOf }),
      `已匯出${label}`,
    )
  }

  return (
    <div className="page">
      <header className="page-header">
        <div><h1>報表匯出</h1><p>報表不含手機與 Email。</p></div>
        <button type="button" className="button primary" disabled={!body.length} onClick={download}><Download size={18} aria-hidden />匯出 Excel</button>
      </header>
      <fieldset className="segmented">
        <legend>報表內容</legend>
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
          <h2>預覽</h2>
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
            {body.length > PREVIEW_ROWS ? `預覽前 ${PREVIEW_ROWS} 筆，匯出檔案包含全部 ${body.length} 筆。` : `共 ${body.length} 筆。`}
            只包含到今天為止的實習日。檔名與第一列會標示為測試資料。
          </p>
        </>
      )}
    </div>
  )
}
