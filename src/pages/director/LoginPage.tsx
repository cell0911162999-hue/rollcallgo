import { useState, type FormEvent } from 'react'
import { PublicShell } from '../../components/PublicShell'
import { useApp } from '../../state/AppState'

/** 所有主任共用一組密碼 */
export function LoginPage() {
  const { server, signIn } = useApp()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password) return setError('請輸入密碼')
    setBusy(true)
    setError(null)
    try {
      await signIn(password)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登入失敗，請再試一次')
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <PublicShell>
    <main className="login">
      <form className="login-form" onSubmit={submit} noValidate>
        <h1>主任登入</h1>
        {error && <p className="error-box" role="alert">{error}</p>}
        {/* 讓瀏覽器能記住密碼，不需使用者填寫 */}
        {!server.demo && <input type="text" name="username" autoComplete="username" value="主任" readOnly hidden />}
        <label className="field">
          <span>密碼</span>
          <input type="password" value={password} autoComplete={server.demo ? 'off' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="button primary large" disabled={busy}>{busy ? '登入中' : '登入'}</button>
        {server.demo && <button type="button" className="text-button" onClick={() => { setPassword(server.demo!.issuePassword()); setError(null) }}>原型：填入示範密碼</button>}
      </form>
    </main>
    </PublicShell>
  )
}
