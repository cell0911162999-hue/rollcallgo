import { ChevronRight, CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AfterCheckIn } from '../components/AfterCheckIn'
import { BadgeIcon, DayCard, DaySteps } from '../components/JourneyParts'
import { PublicShell } from '../components/PublicShell'
import { hasEnded } from '../domain/attendance'
import { earnedBadges, journeyState, type BADGES } from '../domain/journey'
import { formatMonthDay, toDateString, toTimeString } from '../domain/time'
import { NetworkError, type CheckInReceipt, type CheckInRequest, type PublicInfo, type PublicIntern } from '../services/api'
import { journeyKeepsakes, lastSelection, pendingRequest } from '../services/deviceStorage'
import { playSuccess, prepareFeedback } from '../services/feedback'
import { useApp, useNow } from '../state/AppState'

interface Done {
  requestId: string
  receipt: CheckInReceipt
  name: string
  newBadges: (typeof BADGES)[number][]
}

type Phase =
  | { kind: 'idle'; error?: string }
  | { kind: 'sending' }
  | { kind: 'network'; request: CheckInRequest }
  | { kind: 'done'; done: Done }

export function CheckInPage() {
  const { server } = useApp()
  const api = server.public
  const now = useNow()
  const today = toDateString(now)
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [interns, setInterns] = useState<PublicIntern[]>([])
  const [className, setClassName] = useState('')
  const [internId, setInternId] = useState('')
  const [compact, setCompact] = useState(false)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  /** 連點簽到按鈕時，第二下不能落在剛出現的連結或心情上 */
  const [settled, setSettled] = useState(false)
  const inFlight = useRef(false)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    setLoadFailed(false)
    api.getInfo().then((nextInfo) => {
      if (!active) return
      setInfo(nextInfo)
      const last = lastSelection.read()
      if (last && nextInfo.classes.includes(last.className)) {
        setClassName((current) => current || last.className)
        setInternId((current) => current || last.internId)
        setCompact(true)
      }
    }).catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [api, today, attempt])

  useEffect(() => {
    let active = true
    setInterns([])
    if (!className) return
    api.listInterns(className).then((list) => {
      if (!active) return
      setInterns(list)
      // 名冊異動後，記住的人可能已不在班上
      setInternId((id) => (list.some((i) => i.id === id) ? id : ''))
    }).catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [api, className, today, attempt])

  // 結果面板取代按鈕時，把焦點移過去，螢幕報讀器才會接著讀
  useEffect(() => {
    if (phase.kind !== 'network' && phase.kind !== 'done') return
    if (phase.kind === 'done') window.scrollTo(0, 0)
    panel.current?.focus({ preventScroll: phase.kind === 'done' })
  }, [phase.kind])

  useEffect(() => {
    setSettled(false)
    if (phase.kind !== 'done') return
    const timer = setTimeout(() => setSettled(true), 700)
    return () => clearTimeout(timer)
  }, [phase.kind])

  const classes = info?.classes ?? []
  const name = interns.find((i) => i.id === internId)?.name ?? ''
  const loading = !info && !loadFailed
  const busy = phase.kind === 'sending'
  const returning = compact && !!internId && !!name
  /** 正在取得上次選擇者的姓名，先不顯示選單以免畫面閃動 */
  const restoring = loading || (compact && !!internId && interns.length === 0)
  const reset = () => setPhase({ kind: 'idle' })

  /** 以 ref 阻擋連點；同一次簽到的重送沿用相同請求編號 */
  async function send(request: CheckInRequest) {
    if (inFlight.current) return
    inFlight.current = true
    prepareFeedback()
    setPhase({ kind: 'sending' })
    try {
      if (!navigator.onLine) throw new NetworkError()
      const receipt = await api.checkIn(request)
      pendingRequest.clear()
      playSuccess()
      setPhase({ kind: 'done', done: { requestId: request.requestId, receipt, name, newBadges: keep(receipt) } })
    } catch (reason) {
      if (reason instanceof NetworkError) setPhase({ kind: 'network', request })
      else {
        pendingRequest.clear()
        setPhase({ kind: 'idle', error: reason instanceof Error ? reason.message : '簽到沒有完成，請再試一次' })
      }
    } finally {
      inFlight.current = false
    }
  }

  /** 只在伺服器確認後，於本機記下選擇與紀念日期 */
  function keep(receipt: CheckInReceipt): Done['newBadges'] {
    if (!info) return []
    lastSelection.save({ className, internId })
    setCompact(true)
    const date = toDateString(new Date(receipt.checkedInAt))
    const before = new Set(earnedBadges(journeyState(info.days, date, journeyKeepsakes.read(internId))).map((b) => b.id))
    return earnedBadges(journeyState(info.days, date, journeyKeepsakes.add(internId, date))).filter((b) => !before.has(b.id))
  }

  function start() {
    if (!className || !internId) return setPhase({ kind: 'idle', error: '請先選擇班級與姓名' })
    void send({ internId, requestId: pendingRequest.idFor(internId, today) })
  }

  function forget() {
    setClassName('')
    setInternId('')
    setCompact(false)
    reset()
  }

  const day = info ? info.days.filter((d) => d <= today).length : 0
  const total = info?.days.length ?? 0

  if (phase.kind === 'done') {
    const { requestId, receipt, name: who, newBadges } = phase.done
    const badge = newBadges.at(-1)
    return (
      <PublicShell environment={info?.environment}>
        <main className="receipt" ref={panel} tabIndex={-1} aria-labelledby="receipt-title">
          <CircleCheck className="receipt-icon" size={64} strokeWidth={1.75} aria-hidden />
          <h1 id="receipt-title">簽到成功</h1>
          <p className="receipt-who"><time>{toTimeString(new Date(receipt.checkedInAt))}</time><span>{who}</span></p>
          {day > 0 && (
            <div className="unlock" inert={!settled}>
              <p className="unlock-title">今天的卡片解鎖了</p>
              <DayCard day={day} />
              <Link className="unlock-progress" to="/journey">
                <DaySteps day={day} total={total} />
                <span>已走到第 {day} 天，共 {total} 天<ChevronRight size={18} aria-hidden /></span>
              </Link>
              {badge && <p className="unlock-badge"><BadgeIcon id={badge.id} size={24} />達成成就：{badge.zh}</p>}
            </div>
          )}
          <div className="receipt-extra" inert={!settled}><AfterCheckIn requestId={requestId} /></div>
        </main>
      </PublicShell>
    )
  }

  const nextDay = info?.days.find((d) => d > today)
  /** 今天無法簽到的原因；是否受理仍由後端判定 */
  const closed = !info ? null
    : hasEnded(today, info.days) ? '本次實習已結束'
    : !info.isInternshipDay ? '今天不是實習日，不需簽到'
    : classes.length === 0 ? '目前未開放自助簽到，請洽人事主任' : null

  return (
    <PublicShell environment={info?.environment} onForget={forget}>
      <main className="check-in">
        <div className="clock">
          <p>{formatMonthDay(today)}</p>
          <p className="clock-time" role="timer">{toTimeString(now)}</p>
        </div>

        <div className="who">
          <h1 className={returning ? undefined : 'sr-only'}>{returning ? name : '實習生簽到'}</h1>
          {returning ? (
            <p>{className} 班<button type="button" className="text-button" disabled={busy} onClick={() => { setCompact(false); reset() }}>變更身分</button></p>
          ) : !closed && !loadFailed && !restoring && (
            <div className="pickers">
              <label>
                <span className="sr-only">實習班級</span>
                <select value={className} disabled={busy} onChange={(e) => { setClassName(e.target.value); setInternId(''); reset() }}>
                  <option value="">選擇班級</option>
                  {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">姓名</span>
                <select value={internId} disabled={!className || busy} onChange={(e) => { setInternId(e.target.value); reset() }}>
                  <option value="">選擇姓名</option>
                  {interns.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
              </label>
            </div>
          )}
        </div>

        <div className="check-in-action">
          {loadFailed ? (
            <section className="outcome" role="alert">
              <h2>名單沒有載入完成</h2>
              <p>請檢查網路後再試一次。</p>
              <button type="button" className="button primary xlarge" onClick={() => setAttempt(attempt + 1)}>重新載入</button>
            </section>
          ) : closed && phase.kind !== 'network' ? <p className="closed" role="status">{closed}</p> : phase.kind === 'network' ? (
            <section className="outcome" ref={panel} tabIndex={-1} aria-labelledby="outcome-title">
              <h2 id="outcome-title">網路異常，尚未確認簽到</h2>
              <p>請檢查網路後重新送出，不會重複記錄。</p>
              <button type="button" className="button primary xlarge" onClick={() => void send(phase.request)}>重新送出</button>
            </section>
          ) : (
            <>
              <button type="button" className="button primary xlarge" disabled={busy || loading} onClick={start}>
                <span aria-live="polite">{busy ? '簽到中' : loading ? '載入中' : '我到校了'}</span>
              </button>
              {phase.kind === 'idle' && phase.error && (
                <div className="check-in-error" role="alert">
                  <p>{phase.error}</p>
                  {phase.error.includes('已有出勤紀錄') && journeyKeepsakes.read(internId).includes(today) && (
                    <Link className="text-button" to="/journey">看今天解鎖的卡片</Link>
                  )}
                  {phase.error.includes('已有出勤紀錄') && nextDay && server.demo && (
                    <button type="button" className="text-button" onClick={() => { server.demo?.goTo(nextDay); reset() }}>原型：換到下一個實習日再試</button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </PublicShell>
  )
}
