import { LocateFixed, Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { internshipDays, validateSettings } from '../../domain/attendance'
import { evaluateLocation, fenceChanged, VERDICT_HELP, VERDICT_LABEL } from '../../domain/geofence'
import { formatShortDate } from '../../domain/time'
import type { DateString, LocationReport, Settings } from '../../domain/types'
import { readDeviceLocation } from '../../services/location'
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
  const { api, run } = useApp()
  const { settings } = useData()
  const [form, setForm] = useState<Settings>(settings)
  const [locating, setLocating] = useState(false)
  const [reading, setReading] = useState<LocationReport | null>(null)
  const set = (patch: Partial<Settings>) => setForm((f) => {
    const next = { ...f, ...patch }
    return fenceChanged(next, f) ? { ...next, locationConfirmed: false } : next
  })
  const moved = fenceChanged(form, settings)
  const check = reading && evaluateLocation(reading, form)

  async function locate() {
    setLocating(true)
    setReading(await readDeviceLocation())
    setLocating(false)
  }
  const errors = validateSettings(form)
  const dirty = JSON.stringify(form) !== JSON.stringify(settings)
  const days = form.startDate && form.endDate ? internshipDays(form).length : 0

  const input = (key: keyof Settings, label: string, type: string) => {
    const value = form[key] as string | number | null
    const nullable = key === 'latitude' || key === 'longitude'
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type={type} step={nullable ? 'any' : undefined}
          value={value === null || Number.isNaN(value) ? '' : value}
          onChange={(e) => set({
            [key]: type !== 'number' ? e.target.value : nullable && !e.target.value ? null : e.target.valueAsNumber,
          })}
        />
      </label>
    )
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!errors.length) void run(() => api.saveSettings(form), '已儲存設定（僅本次測試有效）')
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
        <div>
          <h2>定位範圍</h2>
          <p>目前是虛構的測試地點，不是學校位置。正式座標與半徑須由你確認，並到校門口、教室等處實地測試。</p>
        </div>
        <div className="form-grid">
          <div className="pair">{input('latitude', '緯度', 'number')}{input('longitude', '經度', 'number')}</div>
          <div className="pair">{input('radiusM', '有效半徑（公尺）', 'number')}{input('maxAccuracyM', '可接受誤差（公尺）', 'number')}</div>
          <div className="locate-tool">
            <button type="button" className="button secondary" disabled={locating} onClick={locate}>
              <LocateFixed size={17} aria-hidden />{locating ? '定位中' : '讀取目前位置並測試'}
            </button>
            {reading?.kind === 'failed' && <p role="status">{VERDICT_HELP[reading.reason].title}。{VERDICT_HELP[reading.reason].help}</p>}
            {reading?.kind === 'position' && check && (
              <div role="status">
                <p>
                  <strong>{VERDICT_LABEL[check.verdict]}</strong>
                  {check.gps && `，距離中心 ${check.gps.distanceM} 公尺`}，誤差 ±{Math.ceil(reading.accuracyM)} 公尺
                </p>
                <button
                  type="button" className="button secondary"
                  onClick={() => set({ latitude: Number(reading.latitude.toFixed(6)), longitude: Number(reading.longitude.toFixed(6)) })}
                >以目前位置作為中心</button>
              </div>
            )}
            <p className="hint">會讀取這台裝置的真實位置。原型只在這個分頁計算，不會傳送或保存。</p>
          </div>
          <label className="check">
            <input type="checkbox" checked={form.locationConfirmed} disabled={moved || form.latitude === null} onChange={(e) => set({ locationConfirmed: e.target.checked })} />
            <span>已確認座標與半徑，並完成實地測試</span>
          </label>
          {moved && <p className="hint">座標或範圍有變更，請先儲存並實地測試，再勾選確認。</p>}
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
