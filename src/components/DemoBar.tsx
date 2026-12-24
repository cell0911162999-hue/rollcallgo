import { FlaskConical } from 'lucide-react'
import { DEMO_DATE } from '../data/mock'
import { toDateString, toTimeString } from '../domain/time'
import { demoClock } from '../services/clock'
import { useNow } from '../state/AppState'

/** 常駐的原型聲明與模擬時間控制 */
export function DemoBar() {
  const now = useNow()
  const date = toDateString(now)
  const time = toTimeString(now)
  return (
    <aside className="demo-bar" aria-label="原型說明">
      <p>
        <FlaskConical size={16} aria-hidden />
        <span>
          <strong>介面原型</strong>
          <span className="demo-detail">人員與紀錄皆為虛構。登入與跨裝置同步皆為模擬，定位預設為模擬。</span>
        </span>
      </p>
      <div className="demo-clock">
        <span>模擬時間</span>
        <input
          type="date" aria-label="模擬日期" value={date}
          onChange={(e) => e.target.value && demoClock.set(e.target.value, time)}
        />
        <input
          type="time" aria-label="模擬時刻" value={time}
          onChange={(e) => e.target.value && demoClock.set(date, e.target.value)}
        />
        <button type="button" onClick={() => demoClock.set(DEMO_DATE, '08:20')}>還原</button>
      </div>
    </aside>
  )
}
