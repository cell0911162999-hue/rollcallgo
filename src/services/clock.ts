/**
 * 畫面顯示用的時鐘。連線版以伺服器時間校正，裝置時間不準也不影響顯示；
 * 原型可指定模擬時間。簽到時間一律由伺服器產生，不採用這裡的值。
 */
import { taipeiDate } from '../domain/time'

let offset = 0
const listeners = new Set<() => void>()
function setOffset(value: number) {
  offset = value
  listeners.forEach((fn) => fn())
}

export const clock = {
  now: () => new Date(Date.now() + offset),
  /** 以伺服器時間校正 */
  sync: (serverNow: string) => setOffset(new Date(serverNow).getTime() - Date.now()),
  /** 原型專用：指定模擬時間 */
  set: (date: string, time: string) => setOffset(taipeiDate(date, time).getTime() - Date.now()),
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  },
}
