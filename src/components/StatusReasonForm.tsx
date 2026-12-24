import { useState, type FormEvent } from 'react'
import { MAX_REASON, STATUS_LABEL } from '../domain/attendance'

/** 常用原因，點選後仍可修改。不預設病名等敏感事由 */
const REASONS = ['現場確認已到校', '手機或網路問題', '已完成請假手續']

/** 選擇狀態並填寫原因 */
export function StatusReasonForm<T extends keyof typeof STATUS_LABEL>({ options, legend, submitLabel, hint, onSubmit, onClose }: {
  options: readonly T[]
  legend: string
  submitLabel: string
  hint: string
  onSubmit(status: T, reason: string): Promise<boolean>
  onClose(): void
}) {
  const [status, setStatus] = useState<T | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!status) return setError('請選擇要更改的狀態')
    if (!reason.trim()) return setError('請填寫原因')
    setError(null)
    if (await onSubmit(status, reason.trim())) onClose()
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="dialog-body status-form">
        {error && <p className="error-box" role="alert">{error}</p>}
        <fieldset className="segmented">
          <legend>{legend}</legend>
          {options.map((s) => (
            <label key={s}>
              <input type="radio" name="status" checked={status === s} onChange={() => { setStatus(s); setError(null) }} />
              <span>{STATUS_LABEL[s]}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>原因<em>必填，{MAX_REASON} 字以內</em></span>
          <textarea rows={3} maxLength={MAX_REASON} value={reason} aria-required onChange={(e) => { setReason(e.target.value); setError(null) }} />
        </label>
        <div className="quick-reasons" role="group" aria-label="常用原因">
          {REASONS.map((r) => <button key={r} type="button" onClick={() => { setReason(r); setError(null) }}>{r}</button>)}
        </div>
        <p className="hint">{hint}</p>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>取消</button>
        <button type="submit" className="button primary">{submitLabel}</button>
      </footer>
    </form>
  )
}
