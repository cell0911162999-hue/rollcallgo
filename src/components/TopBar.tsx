import { Settings } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { PrototypeTag } from './PrototypeTools'

/** 主任端頂列：頁面標題、原型標示與設定 */
export const TopBar = ({ title }: { title: string }) => (
  <header className="topbar">
    <h1>{title}</h1>
    <PrototypeTag />
    <NavLink to="/director/settings" className="icon-button" aria-label="系統設定"><Settings size={22} aria-hidden /></NavLink>
  </header>
)
