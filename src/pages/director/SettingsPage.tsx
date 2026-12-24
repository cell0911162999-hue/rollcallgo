import { Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { isInternshipDay, validateSettings } from '../../domain/attendance'
import { dateRange, formatShortDate } from '../../domain/time'
import type { DateString, Settings } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'

function DateList({ label, help, dates, onChange }: {
  label: string
  help: string
  dates: DateString[]
  onChange(dates: DateString[]): void
}) {
  const [value, setValue] = useState('')
  return (
    <div className="date-list">
      <label className="field">
        <span>{label}</span>
        <span className="inline-add">
          <input type="date" value={value} onChange={(e) => setValue(e.target.value)} />
          <button
            type="button" className="button secondary" disabled={!value || dates.includes(value)} aria-label={`加入${label}`}
            onClick={() => { onChange([...dates, value].sort()); setValue('') }}
          ><Plus size={16} aria-hidden />加入</button>
        </span>
      </label>
      {dates.length === 0 ? <p className="hint">{help}</p> : (
        <ul className="chips">
          {dates.map((d) => (
            <li key={d}>{formatShortDate(d)}
              <button type="button" onClick={() => onChange(dates.filter((x) => x !== d))} aria-label={`移除 ${formatShortDate(d)}`}><X size={16} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function SettingsPage() {
  const { repository, run } = useApp()
  const { settings } = useData()
  const [form, setForm] = useState<Settings>(settings)
  const set = (patch: Partial<Settings>) => setForm((f) => ({ ...f, ...patch }))
  const errors = validateSettings(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(settings)
  const days = form.startDate && form.endDate
    ? new Set([...dateRange(form.startDate, form.endDate), ...form.makeupDays].filter((d) => isInternshipDay(d, form))).size
    : 0

  const input = (key: keyof Settings, label: string, type: string) => {
    const value = form[key] as string | number
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type={type} step={key === 'latitude' || key === 'longitude' ? 'any' : undefined}
          value={typeof value === 'number' && Number.isNaN(value) ? '' : value}
          onChange={(e) => set({ [key]: type === 'number' ? e.target.valueAsNumber : e.target.value })}
        />
      </label>
    )
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!errors.length) void run(() => repository.saveSettings(form), '已儲存設定（僅本次測試有效）')
  }

  return (
    <form className="page settings" onSubmit={submit} noValidate>
      <header className="page-header"><div><h1>設定</h1><p>套用於測試模式，重新整理後會還原。</p></div></header>

      <section>
        <div><h2>實習日期</h2><p>共 {days} 個實習日。週末預設不點名。</p></div>
        <div className="form-grid">
          {input('schoolName', '學校名稱', 'text')}
          <div className="pair">{input('startDate', '開始日期', 'date')}{input('endDate', '結束日期', 'date')}</div>
          <DateList label="停課日" help="尚未設定。國定假日請依學校行事曆加入。" dates={form.holidays} onChange={(holidays) => set({ holidays })} />
          <DateList label="補課日" help="尚未設定。可加入需要到校的週末。" dates={form.makeupDays} onChange={(makeupDays) => set({ makeupDays })} />
        </div>
      </section>

      <section>
        <div><h2>簽到時段</h2><p>超過準時截止後簽到記為遲到，停止簽到後不再受理。</p></div>
        <div className="form-grid triple">
          {input('opensAt', '開放簽到', 'time')}{input('onTimeUntil', '準時截止', 'time')}{input('closesAt', '停止簽到', 'time')}
        </div>
      </section>

      <section>
        <div><h2>定位範圍</h2><p>目前為示意座標，不是學校實際位置。正式使用前請向學校確認。</p></div>
        <div className="form-grid">
          <div className="pair">{input('latitude', '緯度', 'number')}{input('longitude', '經度', 'number')}</div>
          <div className="pair">{input('radiusM', '允許範圍（公尺）', 'number')}{input('maxAccuracyM', '精確度上限（公尺）', 'number')}</div>
        </div>
      </section>

      {errors.length > 0 && <ul className="error-box" role="alert">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      <div className="save-bar">
        <span>{dirty ? '有尚未儲存的變更' : '設定已是最新'}</span>
        <button type="button" className="button" disabled={!dirty} onClick={() => setForm(settings)}>捨棄變更</button>
        <button type="submit" className="button primary" disabled={!dirty || errors.length > 0}>儲存設定</button>
      </div>
    </form>
  )
}
