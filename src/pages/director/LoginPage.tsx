import { useRef, useState, type FormEvent } from 'react'
import { PublicShell } from '../../components/PublicShell'
import { validatePin } from '../../domain/pin'
import { DeviceRevokedError } from '../../services/api'
import { useApp } from '../../state/AppState'

/** 已啟用的手機只需 6 碼；沒有啟用過的手機先輸入一次啟用碼 */
export function LoginPage() {
  const { server, signIn } = useApp()
  const [activated, setActivated] = useState(server.isActivated)
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pinInput = useRef<HTMLInputElement>(null)

  async function open(value: string) {
    if (busy) return
    const invalid = activated ? (/^\d{6}$/.test(value) ? null : '請輸入 6 位數字') : !code.trim() ? '請輸入啟用碼' : validatePin(value)
    if (invalid) return setError(invalid)
    setBusy(true)
    setError(null)
    let bound = activated
    try {
      await signIn(async () => {
        if (activated) return server.signIn(value)
        const session = await server.activate(code, value)
        bound = true
        return session
      })
    } catch (reason) {
      // 已完成綁定但資料沒有載入時，啟用碼已用掉，改以 6 碼重試
      setActivated(bound && !(reason instanceof DeviceRevokedError))
      setError(reason instanceof Error ? reason.message : '沒有完成，請再試一次')
      if (bound) setPin('')
      setBusy(false)
      pinInput.current?.focus()
    }
  }

  function changePin(value: string) {
    const next = value.replace(/\D/g, '').slice(0, 6)
    setPin(next)
    // 每天使用時輸滿 6 碼即進入，不需再按按鈕
    if (activated && next.length === 6) void open(next)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void open(pin)
  }

  function switchTo(next: boolean) {
    setActivated(next)
    setPin('')
    setError(null)
  }

  return (
    <PublicShell>
    <main className="login">
      <form className="login-form" onSubmit={submit} noValidate>
        <h1>{activated ? '主任登入' : '啟用這支手機'}</h1>
        {error && <p className="error-box" role="alert">{error}</p>}
        {!activated && (
          <label className="field">
            <span>啟用碼</span>
            <input value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={12} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        <label className="field">
          <span>{activated ? '6 碼' : '設定 6 碼'}</span>
          <input
            ref={pinInput} className="pin" type={activated ? 'password' : 'text'} inputMode="numeric" autoComplete="off" maxLength={6}
            value={pin} autoFocus={activated} readOnly={busy} onChange={(e) => changePin(e.target.value)}
          />
        </label>
        {!activated && <p className="hint">啟用碼由其他主任在設定中產生。之後在這支手機只需輸入 6 碼。</p>}
        <button type="submit" className="button primary large" disabled={busy}>{busy ? '登入中' : activated ? '登入' : '啟用'}</button>
        {activated
          ? <button type="button" className="text-button" onClick={() => switchTo(false)}>使用啟用碼</button>
          : server.isActivated() && <button type="button" className="text-button" onClick={() => switchTo(true)}>使用 6 碼登入</button>}
        {!activated && server.demo && (
          <button type="button" className="text-button" onClick={() => {
            const demo = server.demo!.issueActivation()
            setCode(demo.code)
            setPin(demo.pin)
            setError(null)
          }}>原型：填入示範啟用碼與 6 碼</button>
        )}
      </form>
    </main>
    </PublicShell>
  )
}
