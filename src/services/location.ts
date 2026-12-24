import type { DeviceLocation } from '../domain/types'

/**
 * 模擬裝置定位，不會讀取真實位置。座標以 src/data/mock.ts 的示意校址為基準。
 * 正式版改用 Geolocation API，同樣只回傳座標與精確度，由後端判斷是否在範圍內。
 */
export const LOCATION_SCENARIOS = {
  in_range: { label: '在校內', location: { latitude: 25.05034, longitude: 121.55, accuracyM: 14 } },
  out_of_range: { label: '離校較遠', location: { latitude: 25.0583, longitude: 121.55, accuracyM: 22 } },
  low_accuracy: { label: '訊號不佳', location: { latitude: 25.0507, longitude: 121.55, accuracyM: 450 } },
  denied: { label: '拒絕授權', location: null },
} as const satisfies Record<string, { label: string; location: DeviceLocation }>

export type LocationScenario = keyof typeof LOCATION_SCENARIOS

export async function simulateLocation(scenario: LocationScenario): Promise<DeviceLocation> {
  await new Promise((resolve) => setTimeout(resolve, 500))
  return LOCATION_SCENARIOS[scenario].location
}
