import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerServiceWorker } from './services/pwa'
import { App } from './App'
import { AppProvider } from './state/AppState'
import './styles/base.css'
import './styles/components.css'
import './styles/public.css'

registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </HashRouter>
  </StrictMode>,
)
