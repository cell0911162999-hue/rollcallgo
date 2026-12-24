import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppMode, Snapshot } from '../domain/types'
import { SessionError, type DirectorApi, type Server } from '../services/api'
import { demoClock } from '../services/clock'
import { createMockServer } from '../services/mockServer'

const server: Server = createMockServer(demoClock.now)

export interface LiveState {
  connected: boolean
  updatedAt: Date | null
  reconnect(): Promise<void>
}

interface AppState {
  server: Server
  signedIn: boolean
  signIn(account: string, password: string): Promise<void>
  signOut(): void
  mode: AppMode
  setMode(mode: AppMode): void
  data: Snapshot | null
  live: LiveState
  /** 主任端資料存取；只能在登入後的頁面使用 */
  api: DirectorApi
  /** 執行寫入後重新載入；成功時顯示訊息，失敗時顯示原因並回傳 false */
  run(action: () => Promise<unknown>, success?: string): Promise<boolean>
  notify(message: string): void
}

const Context = createContext<AppState | null>(null)

export function useApp(): AppState {
  const value = useContext(Context)
  if (!value) throw new Error('useApp 必須在 AppProvider 內使用')
  return value
}

/** 主任登入且資料載入完成的頁面使用 */
export function useData(): Snapshot {
  const { data } = useApp()
  if (!data) throw new Error('資料尚未載入')
  return data
}

export function useNow(): Date {
  const [, tick] = useState(0)
  useEffect(() => {
    const refresh = () => tick((n) => n + 1)
    const timer = setInterval(refresh, 1000)
    const unsubscribe = demoClock.subscribe(refresh)
    return () => {
      clearInterval(timer)
      unsubscribe()
    }
  }, [])
  return demoClock.now()
}

export function AppProvider({ children }: { children: ReactNode }) {
  // 權杖只放在記憶體，關閉或重新整理頁面即登出
  const [token, setToken] = useState<string | null>(null)
  const [data, setData] = useState<Snapshot | null>(null)
  const [mode, setMode] = useState<AppMode>('test')
  const [connected, setConnected] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const loadSeq = useRef(0)
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)

  const notify = useCallback((text: string) => setToast({ id: Date.now(), text }), [])

  const clear = useCallback(() => {
    loadSeq.current++
    setToken(null)
    setData(null)
  }, [])

  /** 同時有多次載入時，只採用最後一次，避免舊資料蓋掉新資料 */
  const refresh = useCallback(async (activeToken: string) => {
    const seq = ++loadSeq.current
    const next = await server.director(activeToken).load()
    if (seq !== loadSeq.current) return
    setData(next)
    setUpdatedAt(demoClock.now())
  }, [])

  const reconnect = useCallback(async () => {
    if (!token) return
    try {
      await server.realtime.reconnect()
      await refresh(token)
    } catch (error) {
      if (error instanceof SessionError) clear()
      setConnected(false)
      notify('目前無法連線，請檢查網路後再試')
    }
  }, [token, refresh, clear, notify])

  useEffect(() => {
    if (!token) return
    const unsubscribe = server.realtime.subscribe({
      onStatus: setConnected,
      onChange: () => void refresh(token).catch((error) => (error instanceof SessionError ? clear() : setConnected(false))),
    })
    const offline = () => setConnected(false)
    const online = () => void reconnect()
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    return () => {
      unsubscribe()
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
    }
  }, [token, refresh, reconnect, clear])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const value = useMemo<AppState>(() => {
    const api = server.director(token ?? '')
    return {
      server, signedIn: token !== null && data !== null, mode, setMode, data, api, notify,
      live: { connected, updatedAt, reconnect },
      async signIn(account, password) {
        const next = await server.signIn(account, password)
        await refresh(next)
        setMode('test')
        setToken(next)
      },
      signOut() {
        if (token) void server.signOut(token)
        clear()
      },
      async run(action, success) {
        try {
          await action()
          if (token) await refresh(token)
          if (success) notify(success)
          return true
        } catch (error) {
          notify(error instanceof Error ? error.message : '操作失敗，請再試一次')
          if (error instanceof SessionError) clear()
          return false
        }
      },
    }
  }, [token, mode, data, notify, connected, updatedAt, reconnect, refresh, clear])

  return (
    <Context.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className="toast" key={toast.id}>{toast.text}</div>}
      </div>
    </Context.Provider>
  )
}
