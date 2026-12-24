import { DatabaseZap } from 'lucide-react'
import type { AppMode } from '../domain/types'
import { useApp } from '../state/AppState'

const options: { value: AppMode; label: string }[] = [
  { value: 'test', label: '測試模式' },
  { value: 'official', label: '正式模式' },
]

export function ModeSwitch() {
  const { mode, setMode } = useApp()
  return (
    <div className="mode-switch" role="group" aria-label="資料模式">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={mode === o.value} onClick={() => setMode(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function OfficialModeNotice() {
  const { setMode } = useApp()
  return (
    <section className="empty-state">
      <DatabaseZap size={32} aria-hidden />
      <h1>正式模式尚未啟用</h1>
      <p>
        正式資料庫還沒有串接，因此這裡沒有名冊、出勤紀錄，也無法匯入或匯出。
        測試模式的資料不會出現在正式模式。
      </p>
      <button type="button" className="button primary" onClick={() => setMode('test')}>回到測試模式</button>
    </section>
  )
}
