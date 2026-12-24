import { BookOpen, CircleCheck, LogOut, UserCog } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DEMO_DATE, DEMO_TIME } from '../data/mock'
import { internshipDays } from '../domain/attendance'
import { toDateString, toTimeString } from '../domain/time'
import type { Server } from '../services/api'
import { demoClock } from '../services/clock'
import { useApp, useNow } from '../state/AppState'
import { Dialog } from './Dialog'
import { InstallHint } from './InstallHint'

type Network = Server['demo']['network']
const NETWORKS: [Network, string][] = [['ok', '正常'], ['offline', '中斷'], ['drop_response', '回應遺失']]

export function AppMenu({ onClose }: { onClose(): void }) {
  const { server, signedIn, signOut, mode, setMode, notify, data } = useApp()
  const [network, setNetwork] = useState<Network>(server.demo.network)
  const now = useNow()
  const date = toDateString(now)
  const time = toTimeString(now)

  async function remoteCheckIn() {
    const name = await server.demo.remoteCheckIn()
    notify(name ? `模擬：${name}剛完成簽到` : '目前不在簽到時段，或已無人可簽到')
  }
  const close = (action: () => void) => () => { onClose(); action() }
  const nextDay = async () => {
    const days = data ? internshipDays(data.settings) : (await server.public.getInfo()).days
    const next = days.find((d) => d > date)
    if (next) demoClock.set(next, DEMO_TIME)
    else notify('已經是最後一個實習日')
    onClose()
  }

  return (
    <Dialog title="選單" onClose={onClose} dismissable>
      <div className="dialog-body menu">
        <nav aria-label="選單">
          <Link to="/" onClick={onClose}><CircleCheck size={20} aria-hidden />實習生簽到</Link>
          <Link to="/journey" onClick={onClose}><BookOpen size={20} aria-hidden />實習旅程</Link>
          <Link to="/director" onClick={onClose}><UserCog size={20} aria-hidden />{signedIn ? '主任後台' : '人事主任登入'}</Link>
          {signedIn && <button type="button" onClick={close(signOut)}><LogOut size={20} aria-hidden />登出</button>}
        </nav>
        <InstallHint />

        <section className="demo" aria-labelledby="demo-title">
          <h3 id="demo-title">原型工具</h3>
          <p className="hint">人員與紀錄皆為虛構，登入與即時同步皆為模擬。</p>
          {signedIn && (
            <div className="segmented" role="group" aria-label="資料模式">
              {([['test', '測試模式'], ['official', '正式模式']] as const).map(([value, label]) => (
                <button key={value} type="button" className="button secondary" aria-pressed={mode === value} onClick={close(() => setMode(value))}>{label}</button>
              ))}
            </div>
          )}
          <div className="demo-clock">
            <label className="field"><span>模擬日期</span><input type="date" value={date} onChange={(e) => e.target.value && demoClock.set(e.target.value, time)} /></label>
            <label className="field"><span>模擬時刻</span><input type="time" value={time} onChange={(e) => e.target.value && demoClock.set(date, e.target.value)} /></label>
          </div>
          <div className="demo-buttons">
            <button type="button" className="button secondary" onClick={() => void nextDay()}>換到下一個實習日</button>
            <button type="button" className="button secondary" onClick={close(() => demoClock.set(DEMO_DATE, DEMO_TIME))}>還原時間</button>
          </div>
          {signedIn ? (
            <div className="demo-buttons">
              <button type="button" className="button secondary" onClick={close(() => void remoteCheckIn())}>模擬一人簽到</button>
              <button type="button" className="button secondary" onClick={close(() => setTimeout(() => void remoteCheckIn(), 5000))}>5 秒後一人簽到</button>
              <button type="button" className="button secondary" onClick={close(() => server.demo.dropRealtime())}>模擬連線中斷</button>
            </div>
          ) : (
            <fieldset className="scenario">
              <legend>模擬網路</legend>
              {NETWORKS.map(([key, label]) => (
                <label key={key}>
                  <input type="radio" name="network" checked={network === key} onChange={() => { setNetwork(key); server.demo.network = key }} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
          )}
        </section>
      </div>
    </Dialog>
  )
}
