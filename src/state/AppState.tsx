import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppMode, Session, Snapshot } from '../domain/types'
import { demoClock } from '../services/clock'
import { createMockRepository } from '../services/mockRepository'
import type { Repository } from '../services/repository'

const repository = createMockRepository(demoClock.now)

interface AppState {
  session: Session | null
  signIn(session: Session): Promise<void>
  signOut(): void
  mode: AppMode
  setMode(mode: AppMode): void
  data: Snapshot | null
  repository: Repository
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

/** 已登入且資料載入完成的頁面使用 */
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
  const [session, setSession] = useState<Session | null>(null)
  const [data, setData] = useState<Snapshot | null>(null)
  const [mode, setMode] = useState<AppMode>('test')
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)

  const notify = useCallback((text: string) => setToast({ id: Date.now(), text }), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const value = useMemo<AppState>(
    () => ({
      session, mode, setMode, data, repository, notify,
      async signIn(next) {
        setData(await repository.load(next))
        setMode('test')
        setSession(next)
      },
      signOut() {
        setSession(null)
        setData(null)
      },
      async run(action, success) {
        try {
          await action()
          if (session) setData(await repository.load(session))
          if (success) notify(success)
          return true
        } catch (error) {
          notify(error instanceof Error ? error.message : '操作失敗，請再試一次')
          return false
        }
      },
    }),
    [session, mode, data, notify],
  )

  return (
    <Context.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className="toast" key={toast.id}>{toast.text}</div>}
      </div>
    </Context.Provider>
  )
}
