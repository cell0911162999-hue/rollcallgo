/** 固定視窗的次數限制。正式版須在後端以資料庫計數，前端限制無法阻擋惡意請求 */
export class RateLimiter {
  private hits = new Map<string, number[]>()
  constructor(private limit: number, private windowMs: number, private clock: () => number = Date.now) {}

  private recent(key: string) {
    const since = this.clock() - this.windowMs
    const list = (this.hits.get(key) ?? []).filter((t) => t > since)
    this.hits.set(key, list)
    return list
  }

  /** 剩餘等待分鐘數；0 表示可以繼續 */
  waitMinutes(key: string): number {
    const list = this.recent(key)
    if (list.length < this.limit) return 0
    return Math.max(1, Math.ceil((list[0]! + this.windowMs - this.clock()) / 60_000))
  }

  hit(key: string) {
    this.recent(key).push(this.clock())
  }

  reset(key: string) {
    this.hits.delete(key)
  }
}
