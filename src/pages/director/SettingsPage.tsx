import { X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { InstallHint } from '../../components/InstallHint'
import { internshipDays, validateSettings } from '../../domain/attendance'
import { formatShortDate } from '../../domain/time'
import type { DateString, Settings } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'
import { DirectorsSection } from './DirectorsSection'
import { RetentionSection } from './RetentionSection'

function DateList({ label, dates, onChange }: {
  label: string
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
          >加入</button>
        </span>
      </label>
      {dates.length > 0 && (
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
  const { api, run, signOut } = useApp()
  const { settings, retention } = useData()
  const [form, setForm] = useState<Settings>(settings)
  const set = (patch: Partial<Settings>) => setForm((f) => ({ ...f, ...patch }))
  const errors = validateSettings(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(settings)
  const days = form.startDate && form.endDate ? internshipDays(form).length : 0

  const input = (key: 'schoolName' | 'startDate' | 'endDate', label: string, type: string) => (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  )

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!errors.length) void run(() => api.saveSettings(form), '已儲存設定')
  }

  return (
    <div className="page settings">
      <form onSubmit={submit} noValidate>
        <fieldset disabled={!!retention.archivedAt}>
          <legend className="section-title">實習期間<span>{days} 個實習日</span></legend>
          {input('schoolName', '學校名稱', 'text')}
          <div className="pair">{input('startDate', '開始日期', 'date')}{input('endDate', '結束日期', 'date')}</div>
          <DateList label="停課日" dates={form.holidays} onChange={(holidays) => set({ holidays })} />
          <DateList label="補課日" dates={form.makeupDays} onChange={(makeupDays) => set({ makeupDays })} />
          {errors.length > 0 && <ul className="error-box" role="alert">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          {dirty && (
            <div className="save-bar">
              <button type="button" className="button secondary" onClick={() => setForm(settings)}>捨棄變更</button>
              <button type="submit" className="button primary" disabled={errors.length > 0}>儲存設定</button>
            </div>
          )}
        </fieldset>
      </form>
      <DirectorsSection />
      <RetentionSection />
      <InstallHint />
      <button type="button" className="button secondary large" onClick={signOut}>登出</button>
    </div>
  )
}
