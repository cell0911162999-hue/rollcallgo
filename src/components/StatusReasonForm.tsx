import { useState, type FormEvent } from 'react'
import { MAX_REASON } from '../domain/attendance'
import type { AttendanceStatus } from '../domain/types'

/** 常用原因，點選後仍可修改。不預設病名等敏感事由 */
const REASONS: Record<AttendanceStatus, string[]> = {
  present: ['現場確認已到校', '手機或網路問題'],
  leave: ['已完成請假手續', '已電話請假'],
  absent: ['已聯繫，確認未到校', '多次聯繫未回應'],
  missing: ['登記錯誤'],
}

/** 填寫原因並確認變更，儲存前不會寫入 */
export function StatusReasonForm({ status, submitLabel, hint, onSubmit, onBack }: {
  status: AttendanceStatus
  submitLabel: string
  hint: string
  onSubmit(reason: string): Promise<boolean>
  onBack(): void
}) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!reason.trim()) return setError('請填寫原因')
    setBusy(true)
    if (!await onSubmit(reason.trim())) setBusy(false)
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="dialog-body">
        {error && <p className="error-box" role="alert">{error}</p>}
        <div className="quick-reasons" role="group" aria-label="常用原因">
          {REASONS[status].map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => { setReason(r); setError(null) }}>{r}</button>)}
        </div>
        <label className="field">
          <span>原因<em>必填，{MAX_REASON} 字以內</em></span>
          <textarea rows={2} maxLength={MAX_REASON} value={reason} aria-required onChange={(e) => { setReason(e.target.value); setError(null) }} />
        </label>
        <p className="hint">{hint}</p>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onBack}>返回</button>
        <button type="submit" className="button primary" disabled={busy}>{submitLabel}</button>
      </footer>
    </form>
  )
}
