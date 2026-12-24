import { CircleCheck, Copy, LoaderCircle, LocateFixed, MapPinOff, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClassPlaque } from '../components/ClassPlaque'
import { InstallHint } from '../components/InstallHint'
import { Badge, Quote } from '../components/JourneyParts'
import { PublicShell } from '../components/PublicShell'
import { STATUS_LABEL } from '../domain/attendance'
import { VERDICT_HELP } from '../domain/geofence'
import { earnedBadges, journeyState, quoteFor, type BADGES } from '../domain/journey'
import { formatLongDate, toDateString, toTimeString, toTimeWithSeconds } from '../domain/time'
import type { LocationVerdict } from '../domain/types'
import { NetworkError, type CheckInReceipt, type CheckInRequest, type PublicInfo, type PublicIntern } from '../services/api'
import { useCopy } from '../services/clipboard'
import { journeyKeepsakes, lastSelection, pendingRequest } from '../services/deviceStorage'
import {
  detectInAppBrowser, LOCATION_SCENARIOS, readDeviceLocation, simulateLocation, type LocationScenario,
} from '../services/location'
import { useApp, useNow } from '../state/AppState'

/** 僅供提示；是否受理由後端判定 */
function windowNote(info: PublicInfo, time: string): { text: string; tone: 'info' | 'late' | 'closed' } {
  if (!info.isInternshipDay) return { text: '今天不是實習日，不需簽到。', tone: 'info' }
  if (time < info.opensAt) return { text: `${info.opensAt} 開放簽到。`, tone: 'info' }
  if (time < info.onTimeUntil) return { text: `${info.onTimeUntil} 前簽到為準時。`, tone: 'info' }
  if (time < info.closesAt) return { text: `已過 ${info.onTimeUntil}，現在簽到會記為遲到。`, tone: 'late' }
  return { text: `今日簽到已於 ${info.closesAt} 截止，請洽人事主任。`, tone: 'closed' }
}

interface Done {
  receipt: CheckInReceipt
  className: string
  name: string
  newBadges: (typeof BADGES)[number][]
}

type Phase =
  | { kind: 'idle'; error?: string }
  | { kind: 'locating' }
  | { kind: 'sending' }
  | { kind: 'review'; verdict: Exclude<LocationVerdict, 'verified'>; request: CheckInRequest }
  | { kind: 'network'; request: CheckInRequest }
  | { kind: 'done'; done: Done }

type LocationSource = 'device' | LocationScenario
type Network = 'ok' | 'offline' | 'drop_response'
const NETWORKS: [Network, string][] = [['ok', '正常'], ['offline', '中斷'], ['drop_response', '回應遺失']]

function ExternalBrowserHint() {
  const copy = useCopy()
  const app = detectInAppBrowser()
  if (!app) return null
  const url = `${location.origin}${location.pathname}`
  return (
    <div className="external-hint">
      <p>你正在使用{app === '應用程式' ? '應用程式' : ` ${app} `}的內建瀏覽器，可能無法定位。請改用 Safari 或 Chrome 開啟。</p>
      {app === 'LINE'
        ? <a className="button secondary" href={`${url}?openExternalBrowser=1`}>以外部瀏覽器開啟</a>
        : <button type="button" className="button secondary" onClick={() => copy(url, '網址')}><Copy size={16} aria-hidden />複製網址</button>}
    </div>
  )
}

export function CheckInPage() {
  const { server } = useApp()
  const api = server.public
  const copy = useCopy()
  const now = useNow()
  const today = toDateString(now)
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [classes, setClasses] = useState<string[]>([])
  const [interns, setInterns] = useState<PublicIntern[]>([])
  const [className, setClassName] = useState('')
  const [internId, setInternId] = useState('')
  const [compact, setCompact] = useState(false)
  const [remember, setRemember] = useState(true)
  const [source, setSource] = useState<LocationSource>('in_range')
  const [network, setNetwork] = useState<Network>(server.demo.network)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const inFlight = useRef(false)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    void Promise.all([api.getInfo(), api.listClasses()]).then(([nextInfo, list]) => {
      if (!active) return
      setInfo(nextInfo)
      setClasses(list)
      const last = lastSelection.read()
      if (last && list.includes(last.className)) {
        setClassName((current) => current || last.className)
        setInternId((current) => current || last.internId)
        setCompact(true)
      }
    })
    return () => { active = false }
  }, [api, today])

  useEffect(() => {
    let active = true
    setInterns([])
    if (!className) return
    void api.listInterns(className).then((list) => {
      if (!active) return
      setInterns(list)
      // 名冊異動後，記住的人可能已不在班上
      setInternId((id) => (list.some((i) => i.id === id) ? id : ''))
    })
    return () => { active = false }
  }, [api, className, today])

  // 結果面板取代按鈕時，把焦點移過去，螢幕報讀器才會接著讀
  useEffect(() => {
    if (phase.kind === 'review' || phase.kind === 'network' || phase.kind === 'done') panel.current?.focus()
  }, [phase.kind])

  const name = interns.find((i) => i.id === internId)?.label ?? ''
  const busy = phase.kind === 'locating' || phase.kind === 'sending'
  const reset = () => setPhase({ kind: 'idle' })

  async function guarded(action: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    try { await action() } finally { inFlight.current = false }
  }

  async function send(request: CheckInRequest) {
    setPhase({ kind: 'sending' })
    try {
      const result = await api.checkIn(request)
      if (result.kind === 'needs_review') return setPhase({ kind: 'review', verdict: result.verdict, request })
      pendingRequest.clear()
      setPhase({ kind: 'done', done: { receipt: result.receipt, className, name, newBadges: keep(result.receipt) } })
    } catch (reason) {
      if (reason instanceof NetworkError) return setPhase({ kind: 'network', request })
      pendingRequest.clear()
      setPhase({ kind: 'idle', error: reason instanceof Error ? reason.message : '簽到沒有完成，請再試一次' })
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

  const start = () => guarded(async () => {
    if (!className || !internId) return setPhase({ kind: 'idle', error: '請先選擇實習班級及姓名' })
    setPhase({ kind: 'locating' })
    const location = source === 'device' ? await readDeviceLocation() : await simulateLocation(source, server.demo.center())
    await send({ internId, requestId: pendingRequest.idFor(internId, today), location, acceptReview: false })
  })
  const resend = (request: CheckInRequest) => guarded(() => send(request))

  function forget() {
    setRemember(false)
    lastSelection.clear()
    journeyKeepsakes.clear()
  }

  const note = info && windowNote(info, toTimeString(now))
  const quote = quoteFor(info ? info.days.filter((d) => d <= today).length : 1)

  return (
    <PublicShell>
      <main className="check-in">
        {phase.kind !== 'done' && (
          <section className="clock" aria-label="目前時間">
            <h1>{info?.schoolName ?? '實習生'}簽到</h1>
            <p>{formatLongDate(today)}</p>
            <p className="clock-time" role="timer">{toTimeWithSeconds(now)}</p>
          </section>
        )}

        {phase.kind === 'done' ? <Receipt {...phase.done} refer={panel} onBack={reset} onCopy={copy} quote={quote} /> : (
          <section className="check-in-form" aria-label="簽到">
            {note && <p className={`window-note window-${note.tone}`}>{note.text}</p>}

            {compact && internId && name ? (
              <div className="identity">
                <ClassPlaque name={className} />
                <strong>{name}</strong>
                <button type="button" className="button" disabled={busy} onClick={() => { setCompact(false); reset() }}>更換</button>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>實習班級</span>
                  <select value={className} disabled={busy} onChange={(e) => { setClassName(e.target.value); setInternId(''); reset() }}>
                    <option value="">請選擇班級</option>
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
                  <span>在這台裝置記住我的選擇與旅程紀念</span>
                </label>
              </>
            )}

            {phase.kind === 'idle' && phase.error && <p className="error-box" role="alert">{phase.error}</p>}

            {phase.kind === 'review' ? (
              <section className="outcome outcome-review" ref={panel} tabIndex={-1} aria-labelledby="outcome-title">
                <MapPinOff size={28} aria-hidden />
                <h2 id="outcome-title">{VERDICT_HELP[phase.verdict].title}</h2>
                <p>{VERDICT_HELP[phase.verdict].help}</p>
                <p><strong>還沒有完成簽到。</strong></p>
                <ExternalBrowserHint />
                <button type="button" className="button primary large" onClick={start}><LocateFixed size={18} aria-hidden />重新定位</button>
                <button type="button" className="button secondary large" onClick={() => resend({ ...phase.request, acceptReview: true })}>
                  送出，由主任確認
                </button>
              </section>
            ) : phase.kind === 'network' ? (
              <section className="outcome outcome-network" ref={panel} tabIndex={-1} aria-labelledby="outcome-title">
                <WifiOff size={28} aria-hidden />
                <h2 id="outcome-title">網路異常，尚未確認簽到</h2>
                <p>沒有收到系統回應。請檢查網路後重新送出，同一次簽到不會重複記錄。</p>
                <button type="button" className="button primary large" onClick={() => resend(phase.request)}>重新送出</button>
              </section>
            ) : (
              <button type="button" className="button primary xlarge" disabled={busy} onClick={start}>
                {busy && <LoaderCircle className="spin" size={22} aria-hidden />}
                <span aria-live="polite">{phase.kind === 'locating' ? '定位中' : phase.kind === 'sending' ? '送出中' : '簽到'}</span>
              </button>
            )}
            <p className="hint">
              按下後取得一次定位，用來判斷是否在學校附近，不保存精確座標。簽到採信任制，請只為自己簽到。找不到姓名時，請洽人事主任。
            </p>

            <InstallHint />
            <details className="disclosure demo">
              <summary>原型工具：定位與網路</summary>
              <div>
                <fieldset className="scenario">
                  <legend>定位結果</legend>
                  {([...Object.entries(LOCATION_SCENARIOS).map(([k, v]) => [k, v.label]), ['device', '本機實測']] as [LocationSource, string][]).map(([key, label]) => (
                    <label key={key}>
                      <input type="radio" name="scenario" checked={source === key} disabled={busy} onChange={() => { setSource(key); reset() }} />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>
                <p className="hint">「本機實測」會讀取這台裝置的真實位置，只在這個分頁計算。測試地點預設在海上，請先由主任端的設定改為你的位置。</p>
                <fieldset className="scenario">
                  <legend>網路</legend>
                  {NETWORKS.map(([key, label]) => (
                    <label key={key}>
                      <input type="radio" name="network" checked={network === key} disabled={busy} onChange={() => { setNetwork(key); server.demo.network = key }} />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
            </details>
          </section>
        )}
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
  const review = receipt.status === 'gps_issue'
  const status = review ? '待主任確認' : STATUS_LABEL[receipt.status]
  return (
    <>
      <section className="receipt" ref={refer} tabIndex={-1} aria-labelledby="receipt-title">
        {review ? <MapPinOff className="receipt-icon gps" size={44} aria-hidden /> : <CircleCheck className="receipt-icon" size={44} aria-hidden />}
        {!review && <p className="greeting" lang="en">Good morning, Teacher!</p>}
        <h1 id="receipt-title">{review ? '已送出，待主任確認' : '簽到成功'}</h1>
        <p className="receipt-time">{toTimeString(at)}</p>
        <p className="receipt-who"><ClassPlaque name={className} /><strong>{name}</strong></p>
        {review && <p>簽到時間已保留，請向人事主任說明。如果已到校，也可以重新簽到。</p>}
        <dl className="voucher">
          <div><dt>日期</dt><dd>{date}</dd></div>
          <div><dt>紀錄</dt><dd>{status}</dd></div>
          <div><dt>憑證編號</dt><dd className="voucher-code">{receipt.code}</dd></div>
        </dl>
        <p className="hint">編號可供主任查對。憑證只在這個畫面顯示，需要時請截圖或複製。</p>
        <button
          type="button" className="button secondary large"
          onClick={() => onCopy(`【測試資料】RollCall GO! 簽到憑證\n${date} ${toTimeString(at)}\n${className} 班 ${name}（${status}）\n憑證編號 ${receipt.code}`, '簽到憑證')}
        ><Copy size={16} aria-hidden />複製憑證</button>
        <button type="button" className="button large" onClick={onBack}>{review ? '重新簽到' : '回到簽到頁'}</button>
      </section>
      {newBadges.length > 0 && (
        <section className="new-badges" aria-labelledby="new-badge-title">
          <h2 id="new-badge-title">旅程新紀念</h2>
          {newBadges.map((b) => <Badge key={b.id} badge={b} earned />)}
        </section>
      )}
      {!review && <Quote {...quote} />}
      <Link className="button secondary large" to="/journey">查看 My Teaching Journey</Link>
    </>
  )
}
