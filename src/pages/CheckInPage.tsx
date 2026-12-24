import { CircleCheck, LoaderCircle, MapPinOff } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { ClassPlaque } from '../components/ClassPlaque'
import { STATUS_LABEL } from '../domain/attendance'
import { formatLongDate, toDateString, toTimeString, toTimeWithSeconds } from '../domain/time'
import type { CheckInReceipt, PublicInfo, PublicIntern } from '../services/api'
import { lastSelection } from '../services/lastSelection'
import { LOCATION_SCENARIOS, simulateLocation, type LocationScenario } from '../services/location'
import { useApp, useNow } from '../state/AppState'

/** 僅供提示；是否受理由後端判定 */
function windowNote(info: PublicInfo, time: string): { text: string; tone: 'info' | 'late' | 'closed' } {
  if (!info.isInternshipDay) return { text: '今天不是實習日，不需簽到。', tone: 'info' }
  if (time < info.opensAt) return { text: `${info.opensAt} 開放簽到。`, tone: 'info' }
  if (time < info.onTimeUntil) return { text: `${info.onTimeUntil} 前簽到為準時。`, tone: 'info' }
  if (time < info.closesAt) return { text: `已過 ${info.onTimeUntil}，現在簽到會記為遲到。`, tone: 'late' }
  return { text: `今日簽到已於 ${info.closesAt} 截止，請洽人事主任。`, tone: 'closed' }
}

type Phase = 'idle' | 'locating' | 'sending'

export function CheckInPage() {
  const { server } = useApp()
  const api = server.public
  const now = useNow()
  const today = toDateString(now)
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [classes, setClasses] = useState<string[]>([])
  const [interns, setInterns] = useState<PublicIntern[]>([])
  const [className, setClassName] = useState('')
  const [internId, setInternId] = useState('')
  const [remember, setRemember] = useState(true)
  const [scenario, setScenario] = useState<LocationScenario>('in_range')
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ receipt: CheckInReceipt; className: string; name: string } | null>(null)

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

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!className || !internId) return setError('請先選擇實習班級及姓名')
    const name = interns.find((i) => i.id === internId)?.label ?? ''
    try {
      setPhase('locating')
      const location = await simulateLocation(scenario)
      setPhase('sending')
      const receipt = await api.checkIn(internId, location)
      if (remember) lastSelection.save({ className, internId })
      else lastSelection.clear()
      setDone({ receipt, className, name })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '簽到沒有完成，請再試一次')
    }
    setPhase('idle')
  }

  const note = info && windowNote(info, toTimeString(now))
  const busy = phase !== 'idle'

  return (
    <div className="public">
      <header className="topbar"><Brand /><span className="mode-tag">測試模式</span></header>
      <main className="check-in">
        <section className="clock" aria-label="目前時間">
          <h1>{info?.schoolName ?? '實習生'}簽到</h1>
          <p>{formatLongDate(today)}</p>
          <p className="clock-time" role="timer">{toTimeWithSeconds(now)}</p>
        </section>

        {done ? (
          <section className="receipt" role="status">
            {done.receipt.status === 'gps_issue'
              ? <MapPinOff className="receipt-icon gps" size={44} aria-hidden />
              : <CircleCheck className="receipt-icon" size={44} aria-hidden />}
            <h2>{done.receipt.status === 'gps_issue' ? '已收到簽到，定位待確認' : '簽到成功'}</h2>
            <p className="receipt-time">{toTimeString(new Date(done.receipt.checkedInAt))}</p>
            <p className="receipt-who"><ClassPlaque name={done.className} /><strong>{done.name}</strong></p>
            <p>
              {done.receipt.status === 'gps_issue'
                ? '這次的定位無法確認在學校範圍內。請在校內開啟定位後重新簽到，或向人事主任說明。'
                : `記為${STATUS_LABEL[done.receipt.status]}。`}
            </p>
            <button type="button" className="button secondary large" onClick={() => { setDone(null); setError(null) }}>
              {done.receipt.status === 'gps_issue' ? '重新簽到' : '回到簽到頁'}
            </button>
          </section>
        ) : (
          <form className="check-in-form" onSubmit={submit} noValidate>
            {note && <p className={`window-note window-${note.tone}`}>{note.text}</p>}
            <label className="field">
              <span>實習班級</span>
              <select value={className} disabled={busy} onChange={(e) => { setClassName(e.target.value); setInternId(''); setError(null) }}>
                <option value="">請選擇班級</option>
                {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
              </select>
            </label>
            <label className="field">
              <span>姓名</span>
              <select value={internId} disabled={!className || busy} onChange={(e) => { setInternId(e.target.value); setError(null) }}>
                <option value="">{className ? '請選擇姓名' : '請先選擇班級'}</option>
                {interns.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox" checked={remember}
                onChange={(e) => { setRemember(e.target.checked); if (!e.target.checked) lastSelection.clear() }}
              />
              <span>在這台裝置記住我的選擇</span>
            </label>
            {error && <p className="error-box" role="alert">{error}</p>}
            <button type="submit" className="button primary xlarge" disabled={busy}>
              {busy && <LoaderCircle className="spin" size={22} aria-hidden />}
              {phase === 'locating' ? '定位中' : phase === 'sending' ? '簽到中' : '簽到'}
            </button>
            <p className="hint">按下後會取得一次定位，供人事主任參考。簽到採信任制，請只為自己簽到。找不到姓名時，請洽人事主任。</p>
            <fieldset className="scenario">
              <legend>原型工具：模擬定位結果</legend>
              {Object.entries(LOCATION_SCENARIOS).map(([key, { label }]) => (
                <label key={key}>
                  <input type="radio" name="scenario" checked={scenario === key} disabled={busy} onChange={() => setScenario(key as LocationScenario)} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
          </form>
        )}
        <Link className="director-link" to="/director">人事主任登入</Link>
      </main>
    </div>
  )
}
