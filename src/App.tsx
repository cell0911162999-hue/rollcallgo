import { CalendarClock, ClipboardCheck, FileDown, Inbox, History, Settings, Users } from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { DemoBar } from './components/DemoBar'
import { Shell, type NavItem } from './components/Shell'
import type { Role } from './domain/types'
import { DashboardPage } from './pages/director/DashboardPage'
import { HistoryPage } from './pages/director/HistoryPage'
import { ReportsPage } from './pages/director/ReportsPage'
import { ReviewPage } from './pages/director/ReviewPage'
import { RosterPage } from './pages/director/RosterPage'
import { SettingsPage } from './pages/director/SettingsPage'
import { CheckInPage } from './pages/intern/CheckInPage'
import { MyRecordsPage } from './pages/intern/MyRecordsPage'
import { LoginPage } from './pages/LoginPage'
import { useApp } from './state/AppState'

const directorNav: NavItem[] = [
  { to: '/director/today', label: '今日出勤', icon: ClipboardCheck },
  { to: '/director/review', label: '審核', icon: Inbox, count: (d) => d.corrections.filter((c) => c.state === 'pending').length },
  { to: '/director/roster', label: '名冊', icon: Users },
  { to: '/director/history', label: '歷史紀錄', icon: History },
  { to: '/director/reports', label: '報表', icon: FileDown },
  { to: '/director/settings', label: '設定', icon: Settings },
]
const internNav: NavItem[] = [
  { to: '/intern/check-in', label: '簽到', icon: ClipboardCheck },
  { to: '/intern/records', label: '我的紀錄', icon: CalendarClock },
]

/** 介面層的角色導向，並非安全機制；正式權限由 Supabase Auth 與 RLS 執行 */
function RoleLayout({ role, nav }: { role: Role; nav: NavItem[] }) {
  const { session } = useApp()
  if (session?.role !== role) return <Navigate to="/" replace />
  return <Shell nav={nav} />
}

export function App() {
  const { session } = useApp()
  const home = session?.role === 'director' ? '/director/today' : '/intern/check-in'
  return (
    <>
      <DemoBar />
      <Routes>
        <Route path="/" element={session ? <Navigate to={home} replace /> : <LoginPage />} />
        <Route element={<RoleLayout role="director" nav={directorNav} />}>
          <Route path="/director/today" element={<DashboardPage />} />
          <Route path="/director/review" element={<ReviewPage />} />
          <Route path="/director/roster" element={<RosterPage />} />
          <Route path="/director/history" element={<HistoryPage />} />
          <Route path="/director/reports" element={<ReportsPage />} />
          <Route path="/director/settings" element={<SettingsPage />} />
        </Route>
        <Route element={<RoleLayout role="intern" nav={internNav} />}>
          <Route path="/intern/check-in" element={<CheckInPage />} />
          <Route path="/intern/records" element={<MyRecordsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
