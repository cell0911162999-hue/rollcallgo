import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { DemoBar } from './components/DemoBar'
import { LoadBoundary, Loading } from './components/LoadBoundary'
import { CheckInPage } from './pages/CheckInPage'

// 簽到頁優先載入；其他畫面用到時才下載
const JourneyPage = lazy(() => import('./pages/JourneyPage').then((m) => ({ default: m.JourneyPage })))
const DirectorApp = lazy(() => import('./pages/director/DirectorApp').then((m) => ({ default: m.DirectorApp })))

export function App() {
  return (
    <>
      <DemoBar />
      <LoadBoundary>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<CheckInPage />} />
            <Route path="/journey" element={<JourneyPage />} />
            <Route path="/director/*" element={<DirectorApp />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </LoadBoundary>
    </>
  )
}
