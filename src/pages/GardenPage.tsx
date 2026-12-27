import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { GardenKeepsake } from '../components/garden/GardenKeepsake'
import { GardenScene } from '../components/garden/GardenScene'
import { PlantIllustration } from '../components/garden/PlantIllustration'
import { Loading } from '../components/LoadBoundary'
import { PublicShell } from '../components/PublicShell'
import { flowerName, gardenOn, STAGES } from '../domain/garden'
import { formatDotDate, toDateString } from '../domain/time'
import { NetworkError, type FinalGarden, type PublicInfo, type SharedGarden } from '../services/api'
import { gardenKeepsake, lastSelection } from '../services/deviceStorage'
import { useApp, useNow } from '../state/AppState'
import '../styles/garden.css'

const POLL_MS = 20_000
const MAX_POLL_MS = 300_000

/** 共同花園。只用唯讀憑證讀取匿名內容，不需要也不顯示任何人的出勤 */
export function GardenPage() {
  const { server } = useApp()
  const today = toDateString(useNow())
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [garden, setGarden] = useState<SharedGarden | null>(null)
  const [final, setFinal] = useState<FinalGarden | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const kept = info && gardenKeepsake.read(info.environment, lastSelection.read()?.internId)
  const readToken = kept?.readToken

  useEffect(() => {
    let active = true
    server.public.getInfo().then((r) => { if (active) setInfo(r) }).catch(() => { if (active) setError('請檢查網路後再試一次。') })
    return () => { active = false }
  }, [server, today, attempt])

  // 前景時定期更新，同時只有一個請求；失敗時逐次延後，離開頁面即取消
  useEffect(() => {
    if (!readToken) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    let failures = 0
    let busy = false
    async function load() {
      clearTimeout(timer)
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const next = await server.public.gardenSnapshot({ readToken: readToken! }, signal)
        if (signal.aborted) return
        failures = 0
        setGarden(next)
        setError(null)
        if (next.final) return
      } catch (reason) {
        if (signal.aborted) return
        failures++
        if (reason instanceof NetworkError) setError('請檢查網路後再試一次。')
        else {
          setGarden(null)
          setError(reason instanceof Error ? reason.message : '請稍後再試。')
        }
      } finally {
        busy = false
      }
      timer = setTimeout(load, Math.min(POLL_MS * 2 ** failures, MAX_POLL_MS))
    }
    const onVisible = () => void load()
    void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [server, readToken, today, attempt])

  const exportable = garden?.exportable
  const content = JSON.stringify(garden)
  useEffect(() => {
    if (!exportable || !readToken) return
    let active = true
    server.public.gardenFinal(readToken).then((r) => { if (active) setFinal(r) }).catch(() => { /* 仍可觀看花園，下次更新時再取 */ })
    return () => { active = false }
  }, [server, exportable, content, readToken])

  if (!info || !garden) {
    const waiting = !error && (!info || !!readToken)
    return (
      <PublicShell environment={info?.environment}>
        <main className="garden">
          {waiting ? <Loading /> : error ? (
            <section className="outcome" role="alert">
              <h1>花園沒有載入完成</h1>
              <p>{error}</p>
              <button type="button" className="button primary large" onClick={() => { setError(null); setAttempt(attempt + 1) }}>重新載入</button>
            </section>
          ) : (
            <section className="outcome">
              <h1>我們的花園</h1>
              <p>完成今天的簽到後，就能從這裡進來。</p>
              <Link className="button primary large" to="/">前往簽到</Link>
            </section>
          )}
        </main>
      </PublicShell>
    )
  }

  const view = gardenOn(today, info.days, garden.watered)
  const mine = kept?.mine
  const stage = mine && STAGES.find((s) => s.id === (garden.exportable ? 'bloom' : mine.stage))!
  return (
    <PublicShell environment={info.environment}>
      <main className="garden">
        {mine && stage && !garden.exportable && (
          <section className="my-plant" aria-label="我的花">
            <PlantIllustration flower={mine.flower} stage={stage.id} label={`${flowerName(mine.flower)}，${stage.name}`} />
            <p>我的{flowerName(mine.flower)}：{stage.name}</p>
          </section>
        )}
        <section aria-labelledby="shared-title">
          <h1 id="shared-title">{garden.exportable ? '我們的花園盛開了！' : '我們的花園'}</h1>
          {final ? (
            <>
              <GardenKeepsake
                key={JSON.stringify(final.garden)}
                view={gardenOn(final.days.at(-1)!, final.days, final.garden.watered)} species={final.garden.species} school={final.schoolName}
                period={`${formatDotDate(final.days[0]!).slice(0, 10)}–${formatDotDate(final.days.at(-1)!).slice(5, 10)}`}
                mark={server.demo ? '原型・虛構資料' : final.environment === 'test' ? '測試環境' : undefined}
              />
              {!final.garden.final && <p className="hint">還可能加入新的花，明天起是最終版本。</p>}
            </>
          ) : (
            <>
              <GardenScene view={view} species={garden.species} label="共同花園的插畫" />
              <p className="garden-caption">{view.caption}</p>
              <p className="hint">大家的花種在一起，花的數量不代表人數。</p>
            </>
          )}
        </section>
      </main>
    </PublicShell>
  )
}
