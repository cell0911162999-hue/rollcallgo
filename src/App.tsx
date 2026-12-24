import { ClipboardCheck, FileDown, History, ListChecks, Settings, Users } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { DemoBar } from './components/DemoBar'
import { Shell, type NavItem } from './components/Shell'
import { CheckInPage } from './pages/CheckInPage'
import { JourneyPage } from './pages/JourneyPage'
import { AuditPage } from './pages/director/AuditPage'
import { DashboardPage } from './pages/director/DashboardPage'
import { HistoryPage } from './pages/director/HistoryPage'
import { LoginPage } from './pages/director/LoginPage'
import { ReportsPage } from './pages/director/ReportsPage'
import { RosterPage } from './pages/director/RosterPage'
import { SettingsPage } from './pages/director/SettingsPage'
import { useApp } from './state/AppState'

const nav: NavItem[] = [
  { to: '/director/today', label: '今日出勤', icon: ClipboardCheck },
  { to: '/director/roster', label: '名冊', icon: Users },
  { to: '/director/history', label: '歷史紀錄', icon: History },
  { to: '/director/reports', label: '報表', icon: FileDown },
  { to: '/director/audit', label: '異動', icon: ListChecks },
  { to: '/director/settings', label: '設定', icon: Settings },
]

export function App() {
  const { signedIn } = useApp()
  return (
    <>
      <DemoBar />
      <Routes>
        <Route path="/" element={<CheckInPage />} />
        <Route path="/journey" element={<JourneyPage />} />
        <Route path="/director" element={signedIn ? <Navigate to="/director/today" replace /> : <LoginPage />} />
        {/* 介面導向，並非安全機制；資料由後端依登入狀態決定是否提供 */}
        <Route element={signedIn ? <Shell nav={nav} /> : <Navigate to="/director" replace />}>
          <Route path="/director/today" element={<DashboardPage />} />
          <Route path="/director/roster" element={<RosterPage />} />
          <Route path="/director/history" element={<HistoryPage />} />
          <Route path="/director/reports" element={<ReportsPage />} />
          <Route path="/director/audit" element={<AuditPage />} />
          <Route path="/director/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
