import { FlaskConical } from 'lucide-react'
import { DEMO_DATE, DEMO_TIME } from '../data/mock'
import { formatShortDate, toDateString, toTimeString } from '../domain/time'
import { demoClock } from '../services/clock'
import { useNow } from '../state/AppState'

/** 常駐的原型聲明；展開後可調整模擬時間 */
export function DemoBar() {
  const now = useNow()
  const date = toDateString(now)
  const time = toTimeString(now)
  return (
    <aside className="demo-bar" aria-label="原型說明">
      <details>
        <summary>
          <FlaskConical size={16} aria-hidden />
          <strong>測試原型，虛構資料</strong>
          <span className="demo-now">{formatShortDate(date)} {time}</span>
        </summary>
        <div className="demo-clock">
          <p>人員與紀錄皆為虛構，登入與即時同步皆為模擬。調整下方時間可測試不同情況。</p>
          <input
            type="date" aria-label="模擬日期" value={date}
            onChange={(e) => e.target.value && demoClock.set(e.target.value, time)}
          />
          <input
            type="time" aria-label="模擬時刻" value={time}
            onChange={(e) => e.target.value && demoClock.set(date, e.target.value)}
          />
          <button type="button" onClick={() => demoClock.set(DEMO_DATE, DEMO_TIME)}>還原</button>
        </div>
      </details>
    </aside>
  )
}
