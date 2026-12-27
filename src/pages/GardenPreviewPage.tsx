import { useEffect, useState } from 'react'
import { GardenKeepsake } from '../components/garden/GardenKeepsake'
import { GardenScene } from '../components/garden/GardenScene'
import { PlantIllustration } from '../components/garden/PlantIllustration'
import { SeedPicker } from '../components/garden/SeedPicker'
import { PublicShell } from '../components/PublicShell'
import { FLOWERS, flowerName, gardenOn, STAGES, stageFor, type FlowerId } from '../domain/garden'
import { formatDotDate, formatShortDate } from '../domain/time'
import type { PublicInfo } from '../services/api'
import { useApp } from '../state/AppState'
import '../styles/garden.css'

const SPECIES = FLOWERS.map((f) => f.id)

/** 美術預覽，只在原型提供。資料皆為虛構，不連接簽到，也不儲存任何選擇 */
export function GardenPreviewPage() {
  const { server } = useApp()
  const [info, setInfo] = useState<PublicInfo | null>(null)
  const [mine, setMine] = useState<FlowerId | null>(null)
  const [skipped, setSkipped] = useState(false)
  const [day, setDay] = useState(1)
  const [moving, setMoving] = useState(false)
  useEffect(() => { void server.public.getInfo().then(setInfo) }, [server])
  if (!info?.days.length) return <PublicShell environment={info?.environment}><main className="garden" /></PublicShell>

  const { days } = info
  const date = days[day - 1]!
  const finished = day === days.length
  const stage = stageFor(day, days.length)!
  const view = gardenOn(date, days, day * 2 > days.length)
  const last = gardenOn(days.at(-1)!, days, true)

  return (
    <PublicShell environment={info.environment}>
      <main className="garden">
        <header>
          <h1 lang="en">Our Little Garden</h1>
          <p>花園美術預覽。拉動日期，看花長大。</p>
        </header>

        <section aria-label="我的花">
          {mine ? (
            <div className="my-plant">
              <PlantIllustration key={`${mine}${day}`} flower={mine} stage={stage.id} watering={!moving} label={`${flowerName(mine)}，${stage.name}`} />
              <h2 aria-live="polite">你的{flowerName(mine)}{stage.message}！</h2>
              <button type="button" className="text-button" onClick={() => setMine(null)}>預覽用：換一種花</button>
            </div>
          ) : skipped ? (
            <p className="skipped">已略過，下次簽到後還可以選。<button type="button" className="text-button" onClick={() => setSkipped(false)}>回到選種</button></p>
          ) : <SeedPicker onPlant={setMine} onSkip={() => setSkipped(true)} />}
        </section>

        <section aria-labelledby="shared-title">
          <h2 id="shared-title">{finished ? '我們的花園盛開了！' : '我們的花園'}</h2>
          <GardenScene view={view} species={SPECIES} label={`共同花園，第 ${day} 天，${stage.name}`} />
          <p className="garden-caption">{view.caption}</p>
          <label className="day-slider">
            <span>第 {day} 天，{formatShortDate(date)}</span>
            <input
              type="range" min={1} max={days.length} value={day}
              onChange={(e) => { setMoving(true); setDay(Number(e.target.value)) }}
              onPointerUp={() => setMoving(false)} onKeyUp={() => setMoving(false)}
            />
          </label>
        </section>

        <section aria-labelledby="stages-title">
          <h2 id="stages-title">八種花的七個階段</h2>
          <div className="stage-grid">
            <div aria-hidden><span />{STAGES.map((s) => <small key={s.id}>{s.name}</small>)}</div>
            {FLOWERS.map((f) => (
              <div key={f.id}><small>{f.name}</small>{STAGES.map((s) => <PlantIllustration key={s.id} flower={f.id} stage={s.id} label={`${f.name}，${s.name}`} />)}</div>
            ))}
          </div>
        </section>

        <section aria-labelledby="keepsake-title">
          <h2 id="keepsake-title">最後一天的紀念圖</h2>
          <GardenKeepsake
            view={last} species={SPECIES} school={info.schoolName} mark="原型・虛構資料"
            period={`${formatDotDate(days[0]!).slice(0, 10)}–${formatDotDate(days.at(-1)!).slice(5, 10)}`}
          />
        </section>
      </main>
    </PublicShell>
  )
}
