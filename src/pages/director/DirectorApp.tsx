import { CalendarDays, LayoutGrid, Settings, Users } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Shell, type NavItem } from '../../components/Shell'
import { useApp } from '../../state/AppState'
import '../../styles/director.css'
import { AuditPage } from './AuditPage'
import { DashboardPage } from './DashboardPage'
import { HistoryPage } from './HistoryPage'
import { LoginPage } from './LoginPage'
import { RecordsLayout } from './RecordsLayout'
import { ReportsPage } from './ReportsPage'
import { RosterPage } from './RosterPage'
import { SettingsPage } from './SettingsPage'

const nav: NavItem[] = [
  { to: '/director/today', label: '總覽', title: '出勤總覽', icon: LayoutGrid },
  { to: '/director/roster', label: '名冊', title: '實習名冊', icon: Users },
  { to: '/director/records', label: '紀錄', title: '歷史紀錄', icon: CalendarDays },
  { to: '/director/settings', label: '設定', title: '系統設定', icon: Settings },
]

/** 介面導向，並非安全機制；資料由後端依登入狀態決定是否提供 */
export function DirectorApp() {
  const { signedIn } = useApp()
  if (!signedIn) return <LoginPage />
  return (
    <Routes>
      <Route element={<Shell nav={nav} />}>
        <Route path="today" element={<DashboardPage />} />
        <Route path="roster" element={<RosterPage />} />
        <Route path="records" element={<RecordsLayout />}>
          <Route index element={<HistoryPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="audit" element={<AuditPage />} />
        </Route>
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/director/today" replace />} />
      </Route>
    </Routes>
  )
}
