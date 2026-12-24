import { ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, DaySteps, Quote } from '../components/JourneyParts'
import { PublicShell } from '../components/PublicShell'
import { BADGES, dayLabel, earnedBadges, journeyState, QUOTES, quoteFor, type JourneyState } from '../domain/journey'
import { dateRange, formatShortDate, toDateString, weekday } from '../domain/time'
import type { PublicInfo } from '../services/api'
import { journeyKeepsakes, lastSelection } from '../services/deviceStorage'
import { useApp, useNow } from '../state/AppState'

/** 依週分列，週內缺的日子（停課日）不顯示 */
function weeks(days: string[]): string[][] {
  const out: string[][] = []
  for (const day of days) {
    const last = out.at(-1)?.at(-1)
    const sameWeek = last && dateRange(last, day).length <= 7 && (weekday(last) || 7) < (weekday(day) || 7)
    if (sameWeek) out.at(-1)!.push(day)
    else out.push([day])
  }
  return out
}

export function JourneyPage() {
  const { server } = useApp()
  const today = toDateString(useNow())
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [preview, setPreview] = useState(false)
  const [keepsakes] = useState(() => {
    const last = lastSelection.read()
    return last ? journeyKeepsakes.read(last.internId) : []
  })
  useEffect(() => { void server.public.getInfo().then(setInfo) }, [server, today])
  if (!info) return <PublicShell><main className="journey" /></PublicShell>

  const { days } = info
  const actual = journeyState(days, today, keepsakes)
  const state: JourneyState = preview ? { day: days.length, total: days.length, keepsakes: days.length, finished: true } : actual
  const earned = new Set(earnedBadges(state).map((b) => b.id))
  const position = state.finished ? '旅程完成' : state.day === 0
    ? (days[0] ? `${formatShortDate(days[0])} 開始` : '尚未設定實習日期')
    : `第 ${state.day} 天，共 ${state.total} 天`

  return (
    <PublicShell>
      <main className="journey">
        <Link className="back-link" to="/"><ChevronLeft size={20} aria-hidden />返回簽到</Link>
        {state.finished && (
          <section className="finale" aria-labelledby="finale-title">
            <p lang="en">Mission Complete</p>
            <h1 id="finale-title">謝謝你，老師。</h1>
            <p>從 {formatShortDate(days[0]!)}到 {formatShortDate(days.at(-1)!)}，{state.total} 個實習日。你走進教室，也走進了孩子的日常。</p>
            <Quote {...QUOTES.at(-1)!} />
            <p className="finale-school">{info.schoolName}</p>
            <p className="finale-note">紀念畫面，可截圖保存。這不是實習證明或出勤證明。</p>
          </section>
        )}

        <header>
          {state.finished ? <h2 className="journey-title" lang="en">My Teaching Journey</h2> : <h1 className="journey-title" lang="en">My Teaching Journey</h1>}
          <p className="journey-day">{state.day > 0 && !state.finished ? <><span lang="en" aria-hidden>{dayLabel(state.day, state.total)}</span><span className="sr-only">{position}</span></> : position}</p>
        </header>

        <section aria-label="實習進度">
          <DaySteps day={state.day} total={state.total} />
          <ol className="journey-weeks">
            {weeks(days).map((week, i) => (
              <li key={week[0]}>
                <span>第 {i + 1} 週</span>
                <ol>
                  {week.map((d) => {
                    const passed = preview || d < today
                    const current = !preview && d === today
                    return (
                      <li key={d} className={current ? 'current' : passed ? 'passed' : ''} aria-current={current ? 'date' : undefined}>
                        <span className="sr-only">{passed ? '已走過 ' : current ? '今天 ' : ''}</span>{Number(d.slice(5, 7))}/{Number(d.slice(8))}
                      </li>
                    )
                  })}
                </ol>
              </li>
            ))}
          </ol>
          <p className="hint">進度依學校設定的實習日計算，不代表個人出勤。</p>
        </section>

        {!state.finished && <Quote {...quoteFor(state.day)} />}

        <section aria-labelledby="badge-title">
          <h2 id="badge-title">成就紀念</h2>
          <ul className="keepsakes">
            {BADGES.map((b) => <li key={b.id}><Badge badge={b} earned={earned.has(b.id)} /></li>)}
          </ul>
          <p className="hint">
            徽章只存在這台裝置，依簽到成功時留下的本機紀念計算，與正式出勤紀錄無關。清除瀏覽器資料或換手機後會重新開始。請假不影響任何徽章。
          </p>
        </section>

        <div className="demo-tool">
          <button type="button" className="button secondary" aria-pressed={preview} onClick={() => { setPreview(!preview); window.scrollTo(0, 0) }}>
            {preview ? '結束預覽' : '預覽實習結束畫面'}
          </button>
          <p className="hint">原型工具，不會新增紀念或出勤紀錄。</p>
        </div>
      </main>
    </PublicShell>
  )
}
