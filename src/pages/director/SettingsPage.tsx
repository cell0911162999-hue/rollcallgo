import { ChevronRight, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { InstallHint } from '../../components/InstallHint'
import { internshipDays, validateSettings } from '../../domain/attendance'
import { formatShortDate } from '../../domain/time'
import type { DateString, Settings } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'
import { PasswordSection } from './PasswordSection'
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

/** 每個項目一行，詳細內容點開才出現 */
export function SettingsPage() {
  const { signOut } = useApp()
  const { settings } = useData()
  const [editing, setEditing] = useState(false)
  return (
    <div className="page settings">
      <button type="button" className="setting-row" aria-haspopup="dialog" onClick={() => setEditing(true)}>
        <span>實習期間<small>{formatShortDate(settings.startDate)}至 {formatShortDate(settings.endDate)}，{internshipDays(settings).length} 個實習日</small></span>
        <ChevronRight size={18} aria-hidden />
      </button>
      <PasswordSection />
      <RetentionSection />
      <InstallHint />
      <button type="button" className="button secondary large" onClick={signOut}>登出</button>
      {editing && <PeriodDialog onClose={() => setEditing(false)} />}
    </div>
  )
}

function PeriodDialog({ onClose }: { onClose(): void }) {
  const { api, run } = useApp()
  const { settings, retention } = useData()
  const [form, setForm] = useState<Settings>(settings)
  const set = (patch: Partial<Settings>) => setForm((f) => ({ ...f, ...patch }))
  const errors = validateSettings(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(settings)

  const input = (key: 'schoolName' | 'startDate' | 'endDate', label: string, type: string) => (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!errors.length && await run(() => api.saveSettings(form), '已儲存設定')) onClose()
  }

  return (
    <Dialog title="實習期間" onClose={onClose} dismissable={!dirty}>
      <form onSubmit={submit} noValidate>
        <fieldset className="dialog-body" disabled={!!retention.archivedAt}>
          {input('schoolName', '學校名稱', 'text')}
          <div className="pair">{input('startDate', '開始日期', 'date')}{input('endDate', '結束日期', 'date')}</div>
          <DateList label="停課日" dates={form.holidays} onChange={(holidays) => set({ holidays })} />
          <DateList label="補課日" dates={form.makeupDays} onChange={(makeupDays) => set({ makeupDays })} />
          {errors.length > 0 && <ul className="error-box" role="alert">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </fieldset>
        <footer className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>取消</button>
          <button type="submit" className="button primary" disabled={!dirty || errors.length > 0}>儲存設定</button>
        </footer>
      </form>
    </Dialog>
  )
}
