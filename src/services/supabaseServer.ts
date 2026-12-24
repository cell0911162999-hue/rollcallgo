import type { DirectorBackend, Server } from './api'
import { createSupabasePublicApi } from './supabasePublic'

/** 主任端程式與 Supabase 套件在登入時才下載 */
export function createSupabaseServer(): Server {
  let backend: Promise<DirectorBackend> | undefined
  const load = () => (backend ??= import('./supabaseDirector').then((m) => m.createDirectorBackend()).catch((error: unknown) => {
    backend = undefined
    throw error
  }))
  return {
    public: createSupabasePublicApi(),
    signIn: async (account, password) => (await load()).signIn(account, password),
    signOut: async () => (await load()).signOut(),
    director: () => new Proxy({} as ReturnType<Server['director']>, {
      get: (_, name) => async (...args: unknown[]) => {
        const api = (await load()).api as unknown as Record<PropertyKey, (...a: unknown[]) => Promise<unknown>>
        return api[name]!(...args)
      },
    }),
    realtime: {
      subscribe(listener) {
        let stop: (() => void) | undefined
        let cancelled = false
        void load().then((b) => { if (!cancelled) stop = b.realtime.subscribe(listener) })
        return () => { cancelled = true; stop?.() }
      },
      reconnect: async () => (await load()).realtime.reconnect(),
    },
  }
}
