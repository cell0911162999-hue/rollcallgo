import { useState } from 'react'
import { useApp } from '../state/AppState'
import { AppMenu } from './AppMenu'

/** 頂列只留標題、原型標示與選單；工具與次要功能都收在選單 */
export function TopBar({ title }: { title?: string }) {
  const { mode } = useApp()
  const [open, setOpen] = useState(false)
  return (
    <header className="topbar">
      <p className="topbar-title">
        <strong className={title ? 'has-title' : undefined}>RollCall GO!</strong>
        {title && <span role="heading" aria-level={1}>{title}</span>}
      </p>
      <span className="mode-tag">{mode === 'test' ? '測試原型・虛構資料' : '正式模式'}</span>
      <button type="button" className="icon-button" aria-label="選單" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M3 9h20M3 17h13" /></svg>
      </button>
      {open && <AppMenu onClose={() => setOpen(false)} />}
    </header>
  )
}
