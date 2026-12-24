import { useState, type FormEvent } from 'react'
import { REASONS } from '../domain/attendance'
import type { AttendanceStatus } from '../domain/types'

/** 選擇原因並確認，按下確認前不會寫入。沒有自由填寫欄位 */
export function StatusReasonForm({ status, submitLabel, onSubmit, onBack }: {
  status: AttendanceStatus
  submitLabel: string
  onSubmit(reason: string): Promise<boolean>
  onBack(): void
}) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !reason) return
    setBusy(true)
    if (!await onSubmit(reason)) setBusy(false)
  }

  return (
    <form onSubmit={submit}>
      <div className="dialog-body">
        <fieldset className="choices stacked">
          <legend>原因</legend>
          {REASONS[status].map((r) => (
            <label key={r}><input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} /><span>{r}</span></label>
          ))}
        </fieldset>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onBack}>返回</button>
        <button type="submit" className="button primary" disabled={busy || !reason}>{submitLabel}</button>
      </footer>
    </form>
  )
}
