import type { AttendanceRecord, GpsReading, LocationReport, LocationVerdict, Settings } from './types'

type Fence = Pick<Settings, 'latitude' | 'longitude' | 'radiusM' | 'maxAccuracyM' | 'locationConfirmed'>

/** 主任端顯示用 */
export const VERDICT_LABEL: Record<LocationVerdict, string> = {
  verified: '範圍內',
  low_accuracy: '精確度不足',
  boundary: '位於邊界',
  out_of_range: '超出範圍',
  not_configured: '未設定校園位置',
  denied: '拒絕定位',
  timeout: '定位逾時',
  unavailable: '無法定位',
}

/** 例如「超出範圍，距離 860 公尺（誤差 ±25）」；主任補登的紀錄沒有定位 */
export function locationText(r: AttendanceRecord): string {
  if (!r.verdict) return ''
  return VERDICT_LABEL[r.verdict] + (r.gps ? `，距離 ${r.gps.distanceM} 公尺（誤差 ±${r.gps.accuracyM}）` : '')
}

/** 簽到頁顯示用：說明發生什麼事與下一步，不透露距離 */
export const VERDICT_HELP: Record<Exclude<LocationVerdict, 'verified'>, { title: string; help: string }> = {
  low_accuracy: { title: '定位不夠精確', help: '請移到窗邊或戶外，等幾秒後重新定位。' },
  boundary: { title: '位置在校園邊界附近', help: '請往校園內移動後重新定位。' },
  out_of_range: { title: '目前不在簽到範圍內', help: '到校後請重新定位。' },
  not_configured: { title: '學校還沒有設定簽到位置', help: '可以先送出，由人事主任確認。' },
  denied: { title: '沒有定位權限', help: '請在瀏覽器或手機設定中，允許這個網站使用位置，再重新定位。' },
  timeout: { title: '定位逾時', help: '請確認手機已開啟定位，移到收訊較好的地方後重新定位。' },
  unavailable: { title: '這台裝置目前無法定位', help: '請確認已開啟定位服務，或改用 Safari、Chrome 開啟。' },
}

/** Haversine 公式，回傳公尺 */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h))))
}

export function isValidPosition(p: { latitude: number; longitude: number; accuracyM: number }): boolean {
  return Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180 && p.accuracyM >= 0 && p.accuracyM < 1e6
}

/**
 * 判定定位是否可信。誤差圈跨越圍欄時無法判斷內外，歸為 boundary。
 * 僅供行政參考：位置可以偽造，通過也不代表本人在場。
 */
export function evaluateLocation(report: LocationReport, s: Fence): { verdict: LocationVerdict; gps?: GpsReading } {
  if (report.kind === 'failed') return { verdict: report.reason }
  if (s.latitude === null || s.longitude === null) return { verdict: 'not_configured' }
  const gps = {
    distanceM: distanceM(s.latitude, s.longitude, report.latitude, report.longitude),
    accuracyM: Math.ceil(report.accuracyM),
  }
  if (gps.accuracyM > s.maxAccuracyM) return { verdict: 'low_accuracy', gps }
  if (gps.distanceM - gps.accuracyM > s.radiusM) return { verdict: 'out_of_range', gps }
  if (gps.distanceM + gps.accuracyM > s.radiusM) return { verdict: 'boundary', gps }
  return { verdict: 'verified', gps }
}

export function validateGeofence(s: Fence): string[] {
  const errors: string[] = []
  const { latitude: lat, longitude: lng } = s
  if ((lat === null) !== (lng === null)) errors.push('緯度與經度須同時填寫或同時留空')
  if ((lat !== null && !(Math.abs(lat) <= 90)) || (lng !== null && !(Math.abs(lng) <= 180))) errors.push('座標超出有效範圍')
  if (!(s.radiusM >= 10 && s.radiusM <= 5000)) errors.push('有效半徑須為 10 至 5000 公尺')
  if (!(s.maxAccuracyM >= 5 && s.maxAccuracyM <= 5000)) errors.push('可接受誤差須為 5 至 5000 公尺')
  if (s.maxAccuracyM > s.radiusM) errors.push('可接受誤差不可大於有效半徑，否則無法判斷是否在校內')
  if (s.locationConfirmed && lat === null) errors.push('尚未設定座標，無法標示為已確認')
  return errors
}

/** 影響判定的欄位有變更時，先前的確認即失效 */
export const fenceChanged = (a: Fence, b: Fence) =>
  a.latitude !== b.latitude || a.longitude !== b.longitude || a.radiusM !== b.radiusM || a.maxAccuracyM !== b.maxAccuracyM
