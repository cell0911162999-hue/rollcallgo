import type { DateString } from '../domain/types'

interface DateRange {
  from: DateString
  to: DateString
}

export interface RangeFilter extends DateRange {
  className: string
}

export function RangeFields({ value, onChange }: { value: DateRange; onChange(next: DateRange): void }) {
  return (
    <>
      <label className="field">
        <span>開始日期</span>
        <input type="date" value={value.from} onChange={(e) => onChange({ from: e.target.value, to: value.to })} />
      </label>
      <label className="field">
        <span>結束日期</span>
        <input type="date" value={value.to} onChange={(e) => onChange({ from: value.from, to: e.target.value })} />
      </label>
    </>
  )
}

export const ClassField = ({ value, onChange, classes }: { value: string; onChange(next: string): void; classes: string[] }) => (
  <label className="field">
    <span>實習班級</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">全部班級</option>
      {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
    </select>
  </label>
)

export function rangeError({ from, to }: DateRange): string | null {
  if (!from || !to) return '請選擇開始與結束日期。'
  if (from > to) return '結束日期不可早於開始日期。'
  return null
}
