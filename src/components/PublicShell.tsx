import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { Brand } from './Brand'

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="public">
      <header className="topbar"><Brand /><span className="mode-tag">測試模式</span></header>
      <nav className="public-nav" aria-label="實習生">
        <NavLink to="/" end>簽到</NavLink>
        <NavLink to="/journey">實習旅程</NavLink>
      </nav>
      {children}
    </div>
  )
}
