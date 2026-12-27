import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { LoadBoundary, Loading } from './components/LoadBoundary'
import { CheckInPage } from './pages/CheckInPage'

// 簽到頁優先載入；其他畫面用到時才下載
const JourneyPage = lazy(() => import('./pages/JourneyPage').then((m) => ({ default: m.JourneyPage })))
const GardenPage = lazy(() => import('./pages/GardenPage').then((m) => ({ default: m.GardenPage })))
const DirectorApp = lazy(() => import('./pages/director/DirectorApp').then((m) => ({ default: m.DirectorApp })))

/** 花園美術預覽只放進原型。連線版的環境變數有值，整段會在建置時移除 */
const GardenPreviewPage = import.meta.env.VITE_SUPABASE_URL
  ? null
  : lazy(() => import('./pages/GardenPreviewPage').then((m) => ({ default: m.GardenPreviewPage })))

export function App() {
  const { key } = useLocation()
  return (
    <LoadBoundary>
      <Suspense fallback={<Loading />}>
        <Routes>
          {/* key：在完成畫面點品牌名稱時，回到乾淨的首頁 */}
          <Route path="/" element={<CheckInPage key={key} />} />
          <Route path="/journey" element={<JourneyPage />} />
          <Route path="/garden" element={<GardenPage />} />
          {GardenPreviewPage && <Route path="/garden-preview" element={<GardenPreviewPage />} />}
          <Route path="/director/*" element={<DirectorApp />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </LoadBoundary>
  )
}
