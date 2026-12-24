import { DatabaseZap } from 'lucide-react'
import { useApp } from '../state/AppState'

export function OfficialModeNotice() {
  const { setMode } = useApp()
  return (
    <section className="empty-state">
      <DatabaseZap size={32} aria-hidden />
      <h2>正式模式尚未啟用</h2>
      <p>
        正式資料庫還沒有串接，因此這裡沒有名冊、出勤紀錄，也無法匯入或匯出。
        測試模式的資料不會出現在正式模式。
      </p>
      <button type="button" className="button primary" onClick={() => setMode('test')}>回到測試模式</button>
    </section>
  )
}
