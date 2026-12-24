import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { formatLongDate } from '../domain/time'
import type { Intern, Role, Settings } from '../domain/types'
import { useApp } from '../state/AppState'

export function LoginPage() {
  const { signIn, repository } = useApp()
  const navigate = useNavigate()
  const [role, setRole] = useState<Role>('intern')
  const [accounts, setAccounts] = useState<Intern[]>([])
  const [settings, setSettings] = useState<Settings>()
  const [internId, setInternId] = useState('')

  // 原型專用：列出示範帳號供切換。正式版登入頁不會取得任何名冊資料。
  useEffect(() => {
    void repository.load({ role: 'director' }).then(({ interns, settings }) => {
      setSettings(settings)
      const active = interns.filter((i) => !i.inactiveSince)
      setAccounts(active)
      // 預設為今日未簽到者，方便直接試走簽到流程
      setInternId((active[1] ?? active[0])?.id ?? '')
    })
  }, [repository])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (role === 'intern' && !internId) return
    await signIn(role === 'director' ? { role } : { role, internId })
    navigate(role === 'director' ? '/director/today' : '/intern/check-in')
  }

  return (
    <main className="login">
      <section className="login-intro">
        <Brand />
        <h1>雙語實習生<br />出勤管理</h1>
        {settings && <p>{settings.schoolName}<br />{formatLongDate(settings.startDate)}<br />至 {formatLongDate(settings.endDate)}</p>}
      </section>
      <form className="login-form" onSubmit={submit}>
        <h2>登入</h2>
        <fieldset className="segmented">
          <legend>身分</legend>
          {([['intern', '實習生'], ['director', '人事主任']] as const).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="role" checked={role === value} onChange={() => setRole(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>示範帳號</span>
          {role === 'intern' ? (
            <select value={internId} onChange={(e) => setInternId(e.target.value)} required>
              {accounts.map((i) => <option key={i.id} value={i.id}>{i.className} 班　{i.name}</option>)}
            </select>
          ) : (
            <select><option>人事主任（示範）</option></select>
          )}
        </label>
        <label className="field">
          <span>密碼</span>
          <input type="password" disabled placeholder="原型不需輸入密碼" />
        </label>
        <button type="submit" className="button primary large">以示範帳號登入</button>
        <p className="hint">此畫面僅供操作示範，沒有驗證身分。請勿輸入真實帳號或密碼。</p>
      </form>
    </main>
  )
}
