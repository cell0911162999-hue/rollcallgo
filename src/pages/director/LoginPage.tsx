import { FlaskConical } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Brand } from '../../components/Brand'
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
    const demo = await server.demo.issueCredentials()
    setAccount(demo.account)
    setPassword(demo.password)
    setError(null)
  }

  return (
    <main className="login">
      <section className="login-intro">
        <Brand />
        <h1>人事主任<br />管理端</h1>
        <p>實習生簽到不需登入，<Link to="/">前往簽到頁</Link></p>
      </section>
      <form className="login-form" onSubmit={submit} noValidate>
        <h2>登入</h2>
        {error && <p className="error-box" role="alert">{error}</p>}
        <label className="field">
          <span>管理員帳號</span>
          <input value={account} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setAccount(e.target.value)} />
        </label>
        <label className="field">
          <span>密碼</span>
          <input type="password" value={password} autoComplete="off" onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="button primary large" disabled={busy}>登入</button>
        <div className="demo-tool">
          <button type="button" className="button secondary" onClick={issue}><FlaskConical size={18} aria-hidden />產生示範帳密並填入</button>
          <p className="hint">原型工具。密碼每次隨機產生，只存在這個分頁。請勿輸入真實密碼。</p>
        </div>
      </form>
    </main>
  )
}
