import { useState, type FormEvent } from 'react'
import { PublicShell } from '../../components/PublicShell'
import { useApp } from '../../state/AppState'

export function LoginPage() {
  const { server, signIn } = useApp()
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!account.trim() || !password) return setError('請輸入帳號及密碼')
    setBusy(true)
    setError(null)
    try {
      await signIn(account, password)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登入失敗，請再試一次')
      setPassword('')
      setBusy(false)
    }
  }

  async function issue() {
    if (!server.demo) return
    const demo = await server.demo.issueCredentials()
    setAccount(demo.account)
    setPassword(demo.password)
    setError(null)
  }

  return (
    <PublicShell>
    <main className="login">
      <form className="login-form" onSubmit={submit} noValidate>
        <h1>人事主任登入</h1>
        {error && <p className="error-box" role="alert">{error}</p>}
        <label className="field">
          <span>管理員帳號</span>
          <input value={account} autoComplete={server.demo ? 'off' : 'username'} autoCapitalize="none" spellCheck={false} onChange={(e) => setAccount(e.target.value)} />
        </label>
        <label className="field">
          <span>密碼</span>
          <input type="password" value={password} autoComplete={server.demo ? 'off' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="button primary large" disabled={busy}>{busy ? '登入中' : '登入'}</button>
        {server.demo && <button type="button" className="text-button" onClick={issue}>原型：產生示範帳密並填入</button>}
      </form>
    </main>
    </PublicShell>
  )
}
