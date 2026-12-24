/**
 * 原型用的模擬時鐘。正式環境的簽到時間一律以伺服器時間為準，
 * 此模組只用於畫面顯示與模擬資料。
 */
import { DEMO_DATE, DEMO_TIME } from '../data/mock'
import { taipeiDate } from '../domain/time'

let offset = taipeiDate(DEMO_DATE, DEMO_TIME).getTime() - Date.now()
const listeners = new Set<() => void>()

export const demoClock = {
  now: () => new Date(Date.now() + offset),
  set(date: string, time: string) {
    offset = taipeiDate(date, time).getTime() - Date.now()
    listeners.forEach((fn) => fn())
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  },
}
