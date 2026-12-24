import { CircleCheck, LoaderCircle, MapPin, MapPinOff } from 'lucide-react'
import { useState } from 'react'
import { ClassPlaque } from '../../components/ClassPlaque'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, evaluateGps, windowState, type WindowState } from '../../domain/attendance'
import { formatLongDate, toDateString, toTimeString, toTimeWithSeconds } from '../../domain/time'
import type { GpsResult, Settings } from '../../domain/types'
import { LOCATION_SCENARIOS, simulateLocation, type LocationScenario } from '../../services/location'
import { useApp, useData, useNow } from '../../state/AppState'

function windowMessage(state: WindowState, s: Settings): string {
  switch (state) {
    case 'not_internship_day': return '今天不是實習日，不需簽到。'
    case 'before': return `${s.opensAt} 開放簽到。`
    case 'on_time': return `${s.onTimeUntil} 前簽到為準時。`
    case 'late': return `已過 ${s.onTimeUntil}，現在簽到會記為遲到。${s.closesAt} 停止簽到。`
    case 'closed': return `今日簽到已於 ${s.closesAt} 截止，請洽人事主任。`
  }
}

export function CheckInPage() {
  const { repository, run, notify } = useApp()
  const data = useData()
  const now = useNow()
  const [scenario, setScenario] = useState<LocationScenario>('in_range')
  const [locating, setLocating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [gps, setGps] = useState<GpsResult | null>(null)

  const { settings } = data
  const intern = data.interns[0]
  if (!intern) return <section className="empty-state"><h1>找不到實習生資料</h1><p>請洽人事主任確認名冊。</p></section>

  const today = toDateString(now)
  const state = windowState(now, settings)
  const row = buildRows(data, today, today, now)[0]
  const record = row?.record
  const open = state === 'on_time' || state === 'late'
  const verdict = gps && evaluateGps(gps, settings)

  async function locate() {
    setLocating(true)
    setGps(await simulateLocation(scenario))
    setLocating(false)
  }

  async function checkIn() {
    if (!gps) return
    setSubmitting(true)
    let status = ''
    const ok = await run(async () => {
      const result = await repository.checkIn(intern!.id, gps)
      status = { present: '簽到完成', late: '簽到完成，記為遲到', gps_issue: '已送出，定位異常待人事主任確認', leave: '' }[result.status]
    })
    if (ok) notify(status)
    setSubmitting(false)
  }

  return (
    <div className="check-in">
      <section className="intern-id">
        <ClassPlaque name={intern.className} large />
        <div>
          <h1>{intern.name}</h1>
          <p>{settings.schoolName}</p>
        </div>
      </section>

      <section className="clock" aria-label="目前時間">
        <p>{formatLongDate(today)}</p>
        <p className="clock-time" role="timer">{toTimeWithSeconds(now)}</p>
        <p className="hint">模擬時間（台北）。正式版以伺服器時間為準。</p>
      </section>

      {record ? (
        <section className="receipt">
          <StatusBadge status={record.status} />
          <h2>
            {record.checkInAt ? `今日 ${toTimeString(new Date(record.checkInAt))} 簽到` : '今日已登記請假'}
          </h2>
          {record.note && <p>{record.note}</p>}
          {record.status === 'gps_issue' && <p>簽到時間已保留，人事主任會再與你確認。</p>}
        </section>
      ) : (
        <>
          <p className={`window-note window-${state}`}>{windowMessage(state, settings)}</p>
          {open && (
            <section className="locate">
              <h2>確認定位</h2>
              <fieldset className="scenario">
                <legend>模擬定位結果</legend>
                {Object.entries(LOCATION_SCENARIOS).map(([key, { label }]) => (
                  <label key={key}>
                    <input
                      type="radio" name="scenario" checked={scenario === key} disabled={locating}
                      onChange={() => { setScenario(key as LocationScenario); setGps(null) }}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className="button secondary large" onClick={locate} disabled={locating}>
                {locating ? <LoaderCircle className="spin" size={20} aria-hidden /> : <MapPin size={20} aria-hidden />}
                {locating ? '定位中' : gps ? '重新定位' : '取得定位'}
              </button>
              <div aria-live="polite">
                {gps && verdict && (
                  <div className={verdict.ok ? 'gps-result ok' : 'gps-result warn'}>
                    {verdict.ok ? <CircleCheck size={20} aria-hidden /> : <MapPinOff size={20} aria-hidden />}
                    <div>
                      <strong>{verdict.reason}</strong>
                      {gps.kind === 'reading' && (
                        <p>距離 {gps.reading.distanceM} 公尺，精確度 ±{gps.reading.accuracyM} 公尺（模擬）</p>
                      )}
                      {!verdict.ok && <p>仍可簽到，會標示為定位異常，由人事主任確認。</p>}
                    </div>
                  </div>
                )}
              </div>
              <button type="button" className="button primary xlarge" disabled={!gps || locating || submitting} onClick={checkIn}>
                簽到
              </button>
              <p className="hint">
                {gps ? '定位僅供參考，不能證明本人在場。' : '取得定位後即可簽到。原型不會讀取你的裝置位置。'}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  )
}
