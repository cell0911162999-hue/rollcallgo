import { ChevronRight, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, DayCard } from '../components/JourneyParts'
import { InstallHint } from '../components/InstallHint'
import { PublicShell } from '../components/PublicShell'
import { BADGES, earnedBadges, journeyState, openedCards, type JourneyState } from '../domain/journey'
import { quoteFor } from '../domain/quotes'
import { formatShortDate, toDateString } from '../domain/time'
import type { PublicInfo } from '../services/api'
import { gardenKeepsake, journeyKeepsakes, lastSelection, soundOff } from '../services/deviceStorage'
import { useApp, useNow } from '../state/AppState'

export function JourneyPage() {
  const { server } = useApp()
  const today = toDateString(useNow())
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [muted, setMuted] = useState(soundOff.read)
  const [internId] = useState(() => lastSelection.read()?.internId ?? '')
  const [keepsakes] = useState(() => journeyKeepsakes.read(internId))
  useEffect(() => {
    setFailed(false)
    server.public.getInfo().then(setInfo).catch(() => setFailed(true))
  }, [server, today, attempt])
  if (!info) {
    return (
      <PublicShell back>
        <main className="journey">
          {failed && (
            <section className="outcome" role="alert">
              <h1>旅程沒有載入完成</h1>
              <p>請檢查網路後再試一次。</p>
              <button type="button" className="button primary xlarge" onClick={() => setAttempt(attempt + 1)}>重新載入</button>
            </section>
          )}
        </main>
      </PublicShell>
    )
  }

  const { days } = info
  const actual = journeyState(days, today, keepsakes)
  const state: JourneyState = preview ? { day: days.length, total: days.length, keepsakes: days.length, finished: true } : actual
  const earned = new Set(earnedBadges(state).map((b) => b.id))
  const opened = preview ? days.length : openedCards(days, today, keepsakes)
  const shown = picked && picked <= opened ? picked : opened
  const position = state.finished ? '旅程完成' : state.day === 0
    ? (days[0] ? `${formatShortDate(days[0])} 開始` : '尚未設定實習日期')
    : `第 ${state.day} 天，共 ${state.total} 天`

  return (
    <PublicShell back environment={info.environment}>
      <main className="journey">
        {state.finished && (
          <section className="finale" aria-labelledby="finale-title">
            <p lang="en">Mission Complete</p>
            <h1 id="finale-title">謝謝你，老師。</h1>
            <p>從 {formatShortDate(days[0]!)}到 {formatShortDate(days.at(-1)!)}，{state.total} 個實習日。</p>
            <p className="finale-school">{info.schoolName}</p>
            <p className="finale-note">紀念畫面，可截圖保存。這不是實習證明或出勤證明。</p>
          </section>
        )}

        <header>
          {state.finished ? <h2 className="journey-title" lang="en">My Teaching Journey</h2> : <h1 className="journey-title" lang="en">My Teaching Journey</h1>}
          <p className="journey-day">{position}</p>
        </header>

        <section className="deck" aria-label="每日卡片">
          {shown > 0 && <div key={shown} aria-live="polite"><DayCard day={shown} quote={quoteFor(days[shown - 1]!, days, internId)} /></div>}
          <ol className="day-grid">
            {days.map((d, i) => {
              const n = i + 1
              const date = `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
              return (
                <li key={d}>
                  {n <= opened ? (
                    <button type="button" aria-pressed={n === shown} aria-label={`第 ${n} 天，${date}`} onClick={() => setPicked(n)}>
                      <strong>{n}</strong><span>{date}</span>
                    </button>
                  ) : (
                    <div><Lock size={18} aria-hidden /><span>{date}</span><span className="sr-only">第 {n} 天，尚未解鎖</span></div>
                  )}
                </li>
              )
            })}
          </ol>
          {!preview && opened < state.day && <p>今天簽到後，解鎖第 {state.day} 張卡片。</p>}
          <p className="hint">過去的日子都會打開，請假不影響。</p>
        </section>

        {gardenKeepsake.read(info.environment) && (
          <Link className="today-card" to="/garden">看看我們的花園<ChevronRight size={18} aria-hidden /></Link>
        )}

        <section aria-labelledby="badge-title">
          <h2 id="badge-title">成就紀念</h2>
          <ul className="keepsakes">
            {BADGES.map((b) => <li key={b.id}><Badge badge={b} earned={earned.has(b.id)} /></li>)}
          </ul>
          <p className="hint">
            只存在這台裝置，與正式出勤紀錄無關，請假不影響。
          </p>
        </section>

        <InstallHint />
        <label className="check">
          <input type="checkbox" checked={!muted} onChange={(e) => { soundOff.save(!e.target.checked); setMuted(!e.target.checked) }} />
          <span>簽到成功時播放音效</span>
        </label>
        {server.demo && <div>
          <button type="button" className="text-button" aria-pressed={preview} onClick={() => { setPreview(!preview); window.scrollTo(0, 0) }}>
            原型：{preview ? '結束預覽' : '預覽實習結束畫面'}
          </button>
        </div>}
      </main>
    </PublicShell>
  )
}
