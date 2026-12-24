import type { LucideIcon } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../state/AppState'
import { OfficialModeNotice } from './OfficialModeNotice'
import { TopBar } from './TopBar'

export interface NavItem {
  to: string
  /** 導覽列短名 */
  label: string
  title: string
  icon: LucideIcon
}

export function Shell({ nav }: { nav: NavItem[] }) {
  const { mode } = useApp()
  const { pathname } = useLocation()
  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => {
        // HashRouter 佔用網址 hash，改以程式移動焦點
        e.preventDefault()
        document.getElementById('main')?.focus()
      }}>跳到主要內容</a>
      <TopBar title={nav.find((n) => pathname.startsWith(n.to))?.title ?? '主任後台'} />
      <nav className="nav" aria-label="主選單">
        {nav.map(({ to, label, title, icon: Icon }) => (
          <NavLink key={to} to={to} aria-label={title}>
            <Icon size={22} aria-hidden />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <main id="main" className="main" tabIndex={-1}>
        {mode === 'official' ? <OfficialModeNotice /> : <Outlet />}
      </main>
    </div>
  )
}
