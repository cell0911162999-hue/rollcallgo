import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { MIN_PASSWORD, validatePassword } from '../../domain/password'
import { useApp } from '../../state/AppState'

export function PasswordSection() {
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="password-title">
      <h2 id="password-title" className="section-title">主任密碼</h2>
      <button type="button" className="button secondary large" aria-haspopup="dialog" onClick={() => setOpen(true)}>更改密碼</button>
      {open && <PasswordDialog onClose={() => setOpen(false)} />}
    </section>
  )
}

function PasswordDialog({ onClose }: { onClose(): void }) {
  const { api, run } = useApp()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const invalid = validatePassword(password)
    setError(invalid)
    if (invalid) return
    setBusy(true)
    if (await run(() => api.changePassword(password), '密碼已更改')) onClose()
    else setBusy(false)
  }

  return (
    <Dialog title="更改密碼" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="dialog-body">
          {error && <p className="error-box" role="alert">{error}</p>}
          <label className="field">
            <span>新密碼（至少 {MIN_PASSWORD} 個字）</span>
            <input value={password} autoComplete="new-password" autoCapitalize="none" spellCheck={false} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <p className="hint">所有主任共用這組密碼。更改後，其他裝置會登出，請告知其他主任。</p>
        </div>
        <footer className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>取消</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? '更改中' : '更改密碼'}</button>
        </footer>
      </form>
    </Dialog>
  )
}
