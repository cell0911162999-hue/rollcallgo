import type { LocationReport } from '../domain/types'

export const LOCATION_TIMEOUT_MS = 15_000

/** 取得一次目前位置。只在使用者按下簽到、重新定位或測試定位時呼叫，不做背景追蹤 */
export function readDeviceLocation(): Promise<LocationReport> {
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    return Promise.resolve({ kind: 'failed', reason: 'unavailable' })
  }
  return new Promise((resolve) => {
    let settled = false
    const finish = (report: LocationReport) => {
      if (settled) return
      settled = true
      clearTimeout(guard)
      resolve(report)
    }
    // 原生逾時不含等待授權的時間，部分內建瀏覽器甚至不會回應，因此另設上限
    const guard = setTimeout(() => finish({ kind: 'failed', reason: 'timeout' }), LOCATION_TIMEOUT_MS * 3)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => finish({
        kind: 'position', latitude: coords.latitude, longitude: coords.longitude, accuracyM: coords.accuracy,
      }),
      (error) => finish({
        kind: 'failed',
        reason: error.code === error.PERMISSION_DENIED ? 'denied' : error.code === error.TIMEOUT ? 'timeout' : 'unavailable',
      }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: LOCATION_TIMEOUT_MS },
    )
  })
}

/** 模擬情境以測試地點為中心，north 為往北的公尺數 */
export const LOCATION_SCENARIOS = {
  in_range: { label: '在校內', north: 38, accuracyM: 14 },
  boundary: { label: '校園邊界', north: 140, accuracyM: 25 },
  out_of_range: { label: '離校較遠', north: 920, accuracyM: 22 },
  low_accuracy: { label: '精確度不足', north: 80, accuracyM: 450 },
  denied: { label: '拒絕授權', reason: 'denied' },
  timeout: { label: '定位逾時', reason: 'timeout' },
} as const

export type LocationScenario = keyof typeof LOCATION_SCENARIOS

export function scenarioReport(key: LocationScenario, center: { latitude: number; longitude: number }): LocationReport {
  const s = LOCATION_SCENARIOS[key]
  if ('reason' in s) return { kind: 'failed', reason: s.reason }
  return { kind: 'position', latitude: center.latitude + s.north / 111_195, longitude: center.longitude, accuracyM: s.accuracyM }
}

export async function simulateLocation(key: LocationScenario, center: { latitude: number; longitude: number }): Promise<LocationReport> {
  await new Promise((resolve) => setTimeout(resolve, 500))
  return scenarioReport(key, center)
}

export type InAppBrowser = 'LINE' | 'Facebook' | 'Instagram' | 'WeChat' | '應用程式'

/** 內建瀏覽器常無法定位或保存設定。判斷不到時回傳 null，不影響簽到 */
export function detectInAppBrowser(ua: string = navigator.userAgent): InAppBrowser | null {
  if (/\bLine\//i.test(ua)) return 'LINE'
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook'
  if (/Instagram/.test(ua)) return 'Instagram'
  if (/MicroMessenger/i.test(ua)) return 'WeChat'
  if (/Android.*; wv\)/.test(ua)) return '應用程式'
  return null
}
