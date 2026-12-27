import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { flowerName, STAGES, type FlowerId } from '../../domain/garden'
import type { AppMode } from '../../domain/types'
import { NetworkError, type MyGarden } from '../../services/api'
import { gardenKeepsake } from '../../services/deviceStorage'
import { useApp } from '../../state/AppState'
import { PlantIllustration } from './PlantIllustration'
import { SeedPicker } from './SeedPicker'
import '../../styles/garden.css'

/** 簽到成功後的個人花園：第一次選種，之後顯示自己的花 */
export function GardenReceipt({ requestId, internId, environment, initial, onShown }: {
  requestId: string; internId: string; environment: AppMode; initial: MyGarden; onShown(): void
}) {
  const { server } = useApp()
  const [mine, setMine] = useState(initial)
  const [before] = useState(() => gardenKeepsake.read(environment, internId)?.mine?.stage)
  const [picker, setPicker] = useState<'closed' | 'open' | 'skipped'>('closed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { flower, stage, watered, readToken } = mine

  useEffect(onShown, [])
  useEffect(() => {
    gardenKeepsake.save(environment, internId, readToken, flower && stage ? { flower, stage } : null)
  }, [environment, internId, readToken, flower, stage])

  async function plant(choice: FlowerId) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      setMine(await server.public.gardenPlant(requestId, choice))
    } catch (reason) {
      // 可能已在另一支手機種下，或上次其實有送達，改顯示後端記錄的花
      const current = await server.public.gardenToday(requestId).catch(() => null)
      if (current?.flower) setMine(current)
      else setError(reason instanceof NetworkError || !(reason instanceof Error) ? '沒有種下，請再試一次' : reason.message)
    }
    setBusy(false)
  }

  if (!flower || !stage) {
    if (picker === 'skipped') return null
    return (
      <section className="garden garden-receipt" aria-label="實習花園">
        {picker === 'open'
          ? <SeedPicker busy={busy} error={error} onPlant={(f) => void plant(f)} onSkip={() => setPicker('skipped')} />
          : (
            <button type="button" className="seed-invite" onClick={() => setPicker('open')}>
              <PlantIllustration flower="daisy" stage="sprout" /><span>選一顆屬於你的種子</span><ChevronRight size={18} aria-hidden />
            </button>
          )}
      </section>
    )
  }
  const { name, message } = STAGES.find((s) => s.id === stage)!
  return (
    <section className="garden garden-receipt" aria-label="我的花">
      <div className="my-plant" aria-live="polite">
        <PlantIllustration flower={flower} stage={stage} watering={watered} label={`${flowerName(flower)}，${name}`} />
        <p>你的{flowerName(flower)}{!watered ? `：${name}` : before === stage ? '喝飽水了！' : `${message}！`}</p>
      </div>
      <Link className="garden-link" to="/garden">看看我們的花園<ChevronRight size={18} aria-hidden /></Link>
    </section>
  )
}
