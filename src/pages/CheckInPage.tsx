import { CircleCheck, Copy, LoaderCircle, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClassPlaque } from '../components/ClassPlaque'
import { InstallHint } from '../components/InstallHint'
import { Badge, Quote } from '../components/JourneyParts'
import { PublicShell } from '../components/PublicShell'
import { DEMO_TIME } from '../data/mock'
import { earnedBadges, journeyState, quoteFor, type BADGES } from '../domain/journey'
import { formatLongDate, toDateString, toTimeString, toTimeWithSeconds } from '../domain/time'
import { NetworkError, type CheckInReceipt, type CheckInRequest, type PublicInfo, type PublicIntern } from '../services/api'
import { useCopy } from '../services/clipboard'
import { demoClock } from '../services/clock'
import { journeyKeepsakes, lastSelection, pendingRequest } from '../services/deviceStorage'
import { useApp, useNow } from '../state/AppState'

/** 僅供提示；是否受理由後端判定 */
function windowNote(info: PublicInfo, time: string): string {
  if (!info.isInternshipDay) return '今天不是實習日，不需簽到。'
  if (time < info.opensAt) return `${info.opensAt} 開放簽到。`
  if (time <= info.closesAt) return `請在 ${info.closesAt} 前簽到。`
  return `今日自助簽到已於 ${info.closesAt} 截止，請洽人事主任。`
}

const greeting = (time: string) => (time < '11:00' ? '早安' : time < '18:00' ? '午安' : '晚安')

interface Done {
  receipt: CheckInReceipt
  className: string
  name: string
  newBadges: (typeof BADGES)[number][]
}

type Phase =
  | { kind: 'idle'; error?: string }
  | { kind: 'sending' }
  | { kind: 'network'; request: CheckInRequest }
  | { kind: 'done'; done: Done }

type Network = 'ok' | 'offline' | 'drop_response'
const NETWORKS: [Network, string][] = [['ok', '正常'], ['offline', '中斷'], ['drop_response', '回應遺失']]

export function CheckInPage() {
  const { server } = useApp()
  const api = server.public
  const copy = useCopy()
  const now = useNow()
  const today = toDateString(now)
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [classes, setClasses] = useState<string[]>([])
  const [interns, setInterns] = useState<PublicIntern[]>([])
  const [className, setClassName] = useState('')
  const [internId, setInternId] = useState('')
  const [compact, setCompact] = useState(false)
  const [remember, setRemember] = useState(true)
  const [network, setNetwork] = useState<Network>(server.demo.network)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const inFlight = useRef(false)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    setLoadFailed(false)
    Promise.all([api.getInfo(), api.listClasses()]).then(([nextInfo, list]) => {
      if (!active) return
      setInfo(nextInfo)
      setClasses(list)
      const last = lastSelection.read()
      if (last && list.includes(last.className)) {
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

  const name = interns.find((i) => i.id === internId)?.label ?? ''
  const loading = !info && !loadFailed
  const busy = phase.kind === 'sending'
  const returning = compact && !!internId && !!name
  const reset = () => setPhase({ kind: 'idle' })

  /** 以 ref 阻擋連點；同一次簽到的重送沿用相同請求編號 */
  async function send(request: CheckInRequest) {
    if (inFlight.current) return
    inFlight.current = true
    setPhase({ kind: 'sending' })
    try {
      if (!navigator.onLine) throw new NetworkError()
      const receipt = await api.checkIn(request)
      pendingRequest.clear()
      setPhase({ kind: 'done', done: { receipt, className, name, newBadges: keep(receipt) } })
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
    if (!remember || !info) return []
    lastSelection.save({ className, internId })
    setCompact(true)
    const date = toDateString(new Date(receipt.checkedInAt))
    const before = new Set(earnedBadges(journeyState(info.days, date, journeyKeepsakes.read(internId))).map((b) => b.id))
    return earnedBadges(journeyState(info.days, date, journeyKeepsakes.add(internId, date))).filter((b) => !before.has(b.id))
  }

  function start() {
    if (!className || !internId) return setPhase({ kind: 'idle', error: '請先選擇實習班級及姓名' })
    void send({ internId, requestId: pendingRequest.idFor(internId, today) })
  }

  function forget() {
    setRemember(false)
    lastSelection.clear()
    journeyKeepsakes.clear()
  }

  const time = toTimeString(now)
  const day = info ? info.days.filter((d) => d <= today).length : 0
  const nextDay = info?.days.find((d) => d > today)
  const quote = quoteFor(day || 1)

  if (phase.kind === 'done') {
    return (
      <PublicShell>
        <main className="check-in">
          <Receipt {...phase.done} refer={panel} onBack={reset} onCopy={copy} quote={quote} />
        </main>
      </PublicShell>
    )
  }

  return (
    <PublicShell>
      <main className="check-in">
        <div className={returning ? 'check-in-main returning' : 'check-in-main'}>
          <section className="clock" aria-label="目前時間">
            <h1>{returning ? <>{greeting(time)}，{name}</> : `${info?.schoolName ?? '實習生'}簽到`}</h1>
            <p>{formatLongDate(today)}</p>
            <p className="clock-time" role="timer">{toTimeWithSeconds(now)}</p>
          </section>

          <section className="check-in-form" aria-label="簽到">
            {info && <p className="window-note">{windowNote(info, time)}</p>}
            {returning ? (
              <div className="identity">
                <ClassPlaque name={className} />
                <button type="button" className="button" disabled={busy} onClick={() => { setCompact(false); reset() }}>不是我，更換</button>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>實習班級</span>
                  <select value={className} disabled={busy || loading} onChange={(e) => { setClassName(e.target.value); setInternId(''); reset() }}>
                    <option value="">{loading ? '載入中' : '請選擇班級'}</option>
                    {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>姓名</span>
                  <select value={internId} disabled={!className || busy} onChange={(e) => { setInternId(e.target.value); reset() }}>
                    <option value="">{className ? '請選擇姓名' : '請先選擇班級'}</option>
                    {interns.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                  </select>
                </label>
                <label className="check">
                  <input type="checkbox" checked={remember} onChange={(e) => (e.target.checked ? setRemember(true) : forget())} />
                  <span>在這台裝置記住我的選擇</span>
                </label>
              </>
            )}

            {phase.kind === 'idle' && phase.error && (
              <div className="error-box" role="alert">
                <p>{phase.error}</p>
                {phase.error.includes('已有出勤紀錄') && nextDay && (
                  <button type="button" className="button secondary" onClick={() => { demoClock.set(nextDay, DEMO_TIME); reset() }}>原型：換到下一個實習日再試</button>
                )}
              </div>
            )}

            {loadFailed ? (
              <section className="outcome" role="alert">
                <WifiOff size={26} aria-hidden />
                <h2>名單沒有載入完成</h2>
                <p>請檢查網路後再試一次。</p>
                <button type="button" className="button primary xlarge" onClick={() => setAttempt(attempt + 1)}>重新載入</button>
              </section>
            ) : phase.kind === 'network' ? (
              <section className="outcome" ref={panel} tabIndex={-1} aria-labelledby="outcome-title">
                <WifiOff size={26} aria-hidden />
                <h2 id="outcome-title">網路異常，尚未確認簽到</h2>
                <p>沒有收到系統回應。請檢查網路後重新送出，不會重複記錄。</p>
                <button type="button" className="button primary xlarge" onClick={() => void send(phase.request)}>重新送出</button>
              </section>
            ) : (
              <button type="button" className="button primary xlarge" disabled={busy || loading} onClick={start}>
                {(busy || loading) && <LoaderCircle className="spin" size={22} aria-hidden />}
                <span aria-live="polite">{busy ? '送出中' : loading ? '載入中' : '簽到'}</span>
              </button>
            )}
          </section>
        </div>

        {day > 0 && info && (
          <Link className="day-progress" to="/journey">
            <span>實習第 {day} 天，共 {info.days.length} 天</span>
            <progress className="journey-bar" value={day} max={info.days.length} aria-hidden />
          </Link>
        )}
        <Quote {...quote} />
        <p className="hint">簽到採信任制，請只為自己簽到。不需要登入，也不會讀取定位。找不到姓名時，請洽人事主任。</p>

        <div>
          <InstallHint />
          <details className="disclosure demo">
            <summary>原型工具：網路與日期</summary>
            <div>
              <fieldset className="scenario">
                <legend>模擬網路</legend>
                {NETWORKS.map(([key, label]) => (
                  <label key={key}>
                    <input type="radio" name="network" checked={network === key} disabled={busy} onChange={() => { setNetwork(key); server.demo.network = key }} />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
              {nextDay && <button type="button" className="button secondary" onClick={() => { demoClock.set(nextDay, DEMO_TIME); reset() }}>換到下一個實習日 {DEMO_TIME}</button>}
              <p className="hint">示範日 3/24 部分人員已有紀錄，換到下一個實習日即可全部重新測試。</p>
            </div>
          </details>
        </div>
        <Link className="director-link" to="/director">人事主任登入</Link>
      </main>
    </PublicShell>
  )
}

function Receipt({ receipt, className, name, newBadges, quote, refer, onBack, onCopy }: Done & {
  quote: { en: string; zh: string }
  refer: React.RefObject<HTMLElement | null>
  onBack(): void
  onCopy(text: string, label: string): void
}) {
  const at = new Date(receipt.checkedInAt)
  const date = formatLongDate(toDateString(at))
  return (
    <>
      <section className="receipt" ref={refer} tabIndex={-1} aria-labelledby="receipt-title">
        <CircleCheck className="receipt-icon" size={48} aria-hidden />
        <h1 id="receipt-title">簽到成功</h1>
        <p className="receipt-time">{toTimeString(at)}</p>
        <p className="receipt-who"><ClassPlaque name={className} /><strong>{name}</strong></p>
        <p>{date}</p>
        <p className="voucher">憑證編號 <span className="voucher-code">{receipt.code}</span></p>
        <button
          type="button" className="button secondary large"
          onClick={() => onCopy(`【測試資料】RollCall GO! 簽到憑證\n${date} ${toTimeString(at)}\n${className} 班 ${name}（已簽到）\n憑證編號 ${receipt.code}`, '簽到憑證')}
        ><Copy size={16} aria-hidden />複製憑證</button>
      </section>
      <Quote {...quote} />
      {newBadges.length > 0 && (
        <section className="new-badges" aria-labelledby="new-badge-title">
          <h2 id="new-badge-title">旅程新紀念</h2>
          {newBadges.map((b) => <Badge key={b.id} badge={b} earned />)}
        </section>
      )}
      <Link className="button secondary large" to="/journey">查看 My Teaching Journey</Link>
      <button type="button" className="button large" onClick={onBack}>回到簽到頁</button>
    </>
  )
}
