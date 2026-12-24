import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
}

let installPrompt: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const setPrompt = (value: InstallPromptEvent | null) => {
  installPrompt = value
  listeners.forEach((f) => f())
}

export function registerServiceWorker() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    setPrompt(e as InstallPromptEvent)
  })
  window.addEventListener('appinstalled', () => setPrompt(null))
  if (import.meta.env.PROD && location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
    // 註冊失敗只影響離線開啟，不影響簽到
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  }
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)

/** Android Chrome 可直接跳出安裝視窗；其他瀏覽器為 null，改顯示操作說明 */
export function useInstallPrompt(): (() => void) | null {
  const event = useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => installPrompt)
  return event ? () => { void event.prompt(); setPrompt(null) } : null
}
