import { NavLink, Outlet } from 'react-router-dom'

export function RecordsLayout() {
  return (
    <>
      <nav className="sub-nav" aria-label="歷史紀錄分類">
        <NavLink to="/director/records" end>出勤紀錄</NavLink>
        <NavLink to="/director/records/reports">報表匯出</NavLink>
        <NavLink to="/director/records/audit">異動紀錄</NavLink>
      </nav>
      <Outlet />
    </>
  )
}
