import type { GpsResult } from '../domain/types'

/**
 * 模擬定位情境。Phase 1 不呼叫 navigator.geolocation，不會讀取裝置位置。
 * 正式版以同樣回傳 GpsResult 的 Geolocation API 實作取代。
 */
export const LOCATION_SCENARIOS = {
  in_range: { label: '在校內', result: { kind: 'reading', reading: { distanceM: 38, accuracyM: 14 } } },
  out_of_range: { label: '離校較遠', result: { kind: 'reading', reading: { distanceM: 920, accuracyM: 22 } } },
  low_accuracy: { label: '訊號不佳', result: { kind: 'reading', reading: { distanceM: 80, accuracyM: 450 } } },
  denied: { label: '拒絕授權', result: { kind: 'denied' } },
} as const satisfies Record<string, { label: string; result: GpsResult }>

export type LocationScenario = keyof typeof LOCATION_SCENARIOS

export async function simulateLocation(scenario: LocationScenario): Promise<GpsResult> {
  await new Promise((resolve) => setTimeout(resolve, 500))
  return LOCATION_SCENARIOS[scenario].result
}
