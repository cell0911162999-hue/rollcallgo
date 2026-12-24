import { supabaseConfig } from '../config/env'
import type { AppMode, DateString } from '../domain/types'
import { NetworkError, type PublicApi, type PublicIntern } from './api'
import { clock } from './clock'

const TIMEOUT_MS = 15_000

interface InfoResponse {
  environment: AppMode
  school_name: string
  is_internship_day: boolean
  days: DateString[]
  server_now: string
  classes: string[]
}

/**
 * 呼叫 Edge Function。沒有收到回應或伺服器異常時，請求可能已處理也可能沒有，
 * 一律拋出 NetworkError，由使用者以同一請求編號重送。
 */
export async function call<T>(action: string, input: Record<string, unknown> = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(`${supabaseConfig.url}/functions/v1/public-api`, {
      method: 'POST', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', apikey: supabaseConfig.key },
      body: JSON.stringify({ action, ...input }),
    }).catch(() => { throw new NetworkError() })
    const body: unknown = await response.json().catch(() => null)
    if (response.ok && body !== null) return body as T
    if (response.status >= 400 && response.status < 500 && body && typeof body === 'object' && 'error' in body) {
      throw new Error(String(body.error))
    }
    throw new NetworkError()
  } finally {
    clearTimeout(timer)
  }
}

/** 免登入端只使用 fetch，不載入 Supabase 套件，簽到頁才能維持輕量 */
export function createSupabasePublicApi(): PublicApi {
  const info = async () => {
    const result = await call<InfoResponse>('info')
    clock.sync(result.server_now)
    return result
  }
  return {
    async getInfo() {
      const r = await info()
      return { environment: r.environment, schoolName: r.school_name, isInternshipDay: r.is_internship_day, days: r.days, classes: r.classes }
    },
    listInterns: (className) => call<PublicIntern[]>('interns', { class_name: className }),
    async checkIn({ internId, requestId }) {
      const r = await call<{ checked_in_at: string }>('check_in', { intern_id: internId, request_id: requestId })
      return { checkedInAt: r.checked_in_at }
    },
    async sendMood(requestId, score) { await call('mood', { request_id: requestId, score }) },
    sendMessage: (requestId, body) => call<string[]>('message', { request_id: requestId, body }),
  }
}
