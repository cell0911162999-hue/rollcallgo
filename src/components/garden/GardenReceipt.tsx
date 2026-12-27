import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
  const result = useRef<HTMLAnchorElement>(null)
  const planted = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { flower, stage, watered, readToken } = mine

  useEffect(onShown, [])
  useEffect(() => {
    gardenKeepsake.save(environment, internId, readToken, flower && stage ? { flower, stage } : null)
  }, [environment, internId, readToken, flower, stage])

  // 選種面板關閉後，把焦點移到自己的花，螢幕報讀器才會接著讀
  useEffect(() => { if (planted.current) result.current?.focus({ preventScroll: true }) }, [flower])

  async function plant(choice: FlowerId) {
    if (busy) return
    setBusy(true)
    planted.current = true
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
    return <section className="garden garden-receipt" aria-label="實習花園"><SeedPicker busy={busy} error={error} onPlant={(f) => void plant(f)} /></section>
  }
  const { name, message } = STAGES.find((s) => s.id === stage)!
  return (
    <section className="garden garden-receipt" aria-label="我的花">
      <Link className="garden-row" to="/garden" ref={result}>
        <PlantIllustration flower={flower} stage={stage} watering={watered} small />
        <span>你的{flowerName(flower)}{!watered ? `：${name}` : before === stage ? '喝飽水了！' : `${message}！`}<small>看看我們的花園</small></span>
        <ChevronRight size={18} aria-hidden />
      </Link>
    </section>
  )
}
