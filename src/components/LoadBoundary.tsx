import { LoaderCircle } from 'lucide-react'
import { Component, type ReactNode } from 'react'

export const Loading = () => (
  <p className="loading" role="status"><LoaderCircle className="spin" size={22} aria-hidden />載入中</p>
)

/** 畫面檔案下載失敗（收訊不佳或網站剛更新）時，提供重新載入 */
export class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="empty-state" role="alert">
        <h1>畫面沒有載入完成</h1>
        <p>可能是網路不穩，或網站剛更新。請檢查網路後重新載入。</p>
        <button type="button" className="button primary" onClick={() => location.reload()}>重新載入</button>
      </main>
    )
  }
}
