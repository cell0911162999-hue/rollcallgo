import { LogOut, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import type { Snapshot } from '../domain/types'
import { useApp } from '../state/AppState'
import { Brand } from './Brand'
import { ModeSwitch, OfficialModeNotice } from './Mode'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** 待處理件數，大於 0 時顯示 */
  count?: (data: Snapshot) => number
}

export function Shell({ nav }: { nav: NavItem[] }) {
  const { session, signOut, mode, data } = useApp()
  const isDirector = session?.role === 'director'
  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => {
        // HashRouter 佔用網址 hash，改以程式移動焦點
        e.preventDefault()
        document.getElementById('main')?.focus()
      }}>跳到主要內容</a>
      <header className="topbar">
        <Brand />
        <div className="topbar-actions">
          {isDirector ? <ModeSwitch /> : <span className="mode-tag">測試模式</span>}
          <button type="button" className="icon-button on-dark" onClick={signOut} aria-label="登出" title="登出">
            <LogOut size={20} aria-hidden />
          </button>
        </div>
      </header>
      <nav className="nav" aria-label="主選單">
        {nav.map(({ to, label, icon: Icon, count }) => {
          const n = data && mode === 'test' ? (count?.(data) ?? 0) : 0
          return (
            <NavLink key={to} to={to}>
              <Icon size={20} aria-hidden />
              <span>{label}</span>
              {n > 0 && <span className="nav-count">{n}<span className="sr-only"> 件待審</span></span>}
            </NavLink>
          )
        })}
      </nav>
      <main id="main" className="main" tabIndex={-1}>
        {isDirector && mode === 'official' ? <OfficialModeNotice /> : <Outlet />}
      </main>
    </div>
  )
}
