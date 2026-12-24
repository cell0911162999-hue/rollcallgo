import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DEMO_DATE, DEMO_TIME } from '../data/mock'
import { internshipDays } from '../domain/attendance'
import { toDateString, toTimeString } from '../domain/time'
import type { Server } from '../services/api'
import { demoClock } from '../services/clock'
import { useApp, useNow } from '../state/AppState'
import { Dialog } from './Dialog'

type Network = Server['demo']['network']
const NETWORKS: [Network, string][] = [['ok', '正常'], ['offline', '中斷'], ['drop_response', '回應遺失']]

/** 標示這是原型，並收納所有測試工具。正式版整個移除 */
export function PrototypeTag() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="text-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>原型・虛構資料</button>
      {open && <Tools onClose={() => setOpen(false)} />}
    </>
  )
}

function Tools({ onClose }: { onClose(): void }) {
  const { server, signedIn, mode, setMode, notify, data } = useApp()
  const [network, setNetwork] = useState<Network>(server.demo.network)
  const now = useNow()
  const date = toDateString(now)
  const time = toTimeString(now)

  async function remoteCheckIn() {
    const name = await server.demo.remoteCheckIn()
    notify(name ? `模擬：${name}剛完成簽到` : '目前無法簽到，或已無人可簽到')
  }
  const close = (action: () => void) => () => { onClose(); action() }
  const days = async () => data ? internshipDays(data.settings) : (await server.public.getInfo()).days
  const nextDay = async () => {
    const next = (await days()).find((d) => d > date)
    if (next) demoClock.set(next, DEMO_TIME)
    else notify('已經是最後一個實習日')
    onClose()
  }

  return (
    <Dialog title="原型工具" onClose={onClose} dismissable>
      <div className="dialog-body tools">
        <p className="hint">人員與紀錄皆為虛構，登入與即時同步皆為模擬。重新整理後還原。</p>
        <nav aria-label="切換畫面">
          <Link to="/" onClick={onClose}>實習生簽到</Link>
          <Link to="/journey" onClick={onClose}>實習旅程</Link>
          <Link to="/director" onClick={onClose}>{signedIn ? '主任後台' : '人事主任登入'}</Link>
        </nav>
        {signedIn && (
          <div className="tool-buttons" role="group" aria-label="資料模式">
            {([['test', '測試模式'], ['official', '正式模式']] as const).map(([value, label]) => (
              <button key={value} type="button" className="button secondary" aria-pressed={mode === value} onClick={close(() => setMode(value))}>{label}</button>
            ))}
          </div>
        )}
        <div className="pair">
          <label className="field"><span>模擬日期</span><input type="date" value={date} onChange={(e) => e.target.value && demoClock.set(e.target.value, time)} /></label>
          <label className="field"><span>模擬時刻</span><input type="time" value={time} onChange={(e) => e.target.value && demoClock.set(date, e.target.value)} /></label>
        </div>
        <div className="tool-buttons">
          <button type="button" className="button secondary" onClick={() => void nextDay()}>換到下一個實習日</button>
          <button type="button" className="button secondary" onClick={close(() => demoClock.set(DEMO_DATE, DEMO_TIME))}>還原時間</button>
        </div>
        {signedIn ? (
          <div className="tool-buttons">
            <button type="button" className="button secondary" onClick={close(() => void remoteCheckIn())}>模擬一人簽到</button>
            <button type="button" className="button secondary" onClick={close(() => setTimeout(() => void remoteCheckIn(), 5000))}>5 秒後一人簽到</button>
            <button type="button" className="button secondary" onClick={close(() => server.demo.dropRealtime())}>模擬連線中斷</button>
          </div>
        ) : (
          <fieldset className="choices">
            <legend>模擬網路</legend>
            {NETWORKS.map(([key, label]) => (
              <label key={key}>
                <input type="radio" name="network" checked={network === key} onChange={() => { setNetwork(key); server.demo.network = key }} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </Dialog>
  )
}
