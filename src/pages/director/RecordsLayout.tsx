import { NavLink, Outlet } from 'react-router-dom'

export function RecordsLayout() {
  return (
    <>
      <nav className="sub-nav" aria-label="紀錄分類">
        <NavLink to="/director/records" end>出勤</NavLink>
        <NavLink to="/director/records/reports">報表</NavLink>
        <NavLink to="/director/records/audit">異動</NavLink>
      </nav>
      <Outlet />
    </>
  )
}
