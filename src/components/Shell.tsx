import type { LucideIcon } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { formatMonthDay, toDateString } from '../domain/time'
import { useApp, useNow } from '../state/AppState'
import { OfficialModeNotice } from './OfficialModeNotice'
import { TopBar } from './TopBar'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

export function Shell({ nav }: { nav: NavItem[] }) {
  const { mode } = useApp()
  const { pathname } = useLocation()
  const today = formatMonthDay(toDateString(useNow()))
  const page = nav.find((n) => pathname.startsWith(n.to))
  // 總覽以今日日期為標題
  const title = page === nav[0] ? today : page?.label ?? '設定'
  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => {
        // HashRouter 佔用網址 hash，改以程式移動焦點
        e.preventDefault()
        document.getElementById('main')?.focus()
      }}>跳到主要內容</a>
      <TopBar title={title} />
      <nav className="nav" aria-label="主選單">
        {nav.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to}>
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
