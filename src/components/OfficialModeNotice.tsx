import { useApp } from '../state/AppState'

export function OfficialModeNotice() {
  const { setMode } = useApp()
  return (
    <section className="empty-state">
      <h2>正式模式尚未啟用</h2>
      <p>
        正式資料庫還沒有串接。測試資料不會出現在這裡。
      </p>
      <button type="button" className="button primary" onClick={() => setMode('test')}>回到測試模式</button>
    </section>
  )
}
