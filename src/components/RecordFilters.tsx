import type { DateString } from '../domain/types'

export interface RangeFilter {
  from: DateString
  to: DateString
  className: string
}

/** 歷史紀錄與報表共用的日期區間及班級篩選 */
export function RecordFilters({ value, onChange, classes }: {
  value: RangeFilter
  onChange(next: RangeFilter): void
  classes: string[]
}) {
  return (
    <>
      <label className="field">
        <span>開始日期</span>
        <input type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
      </label>
      <label className="field">
        <span>結束日期</span>
        <input type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
      </label>
      <label className="field">
        <span>實習班級</span>
        <select value={value.className} onChange={(e) => onChange({ ...value, className: e.target.value })}>
          <option value="">全部班級</option>
          {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
        </select>
      </label>
    </>
  )
}

export function rangeError({ from, to }: RangeFilter): string | null {
  if (!from || !to) return '請選擇開始與結束日期。'
  if (from > to) return '結束日期不可早於開始日期。'
  return null
}
