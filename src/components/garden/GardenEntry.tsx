import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import type { AppMode } from '../../domain/types'
import { NetworkError, type MyGarden } from '../../services/api'
import { useApp } from '../../state/AppState'

const GardenReceipt = lazy(() => import('./GardenReceipt').then((m) => ({ default: m.GardenReceipt })))

/** 花園的任何錯誤都不影響簽到成功畫面 */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() { return this.state.failed ? null : this.props.children }
}

/**
 * 簽到成功後才詢問花園。未啟用或載入失敗時不顯示任何內容，也不下載花園的程式；
 * 漏掉的澆水由後端在下次簽到時補上。
 */
export function GardenEntry(props: { requestId: string; internId: string; environment: AppMode; onShown(): void }) {
  const { requestId } = props
  const { server } = useApp()
  const [initial, setInitial] = useState<MyGarden | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let active = true
    const load = (retries: number) => {
      server.public.gardenToday(requestId).then((r) => { if (active) setInitial(r) }).catch((reason) => {
        if (active && retries && reason instanceof NetworkError) timer = setTimeout(() => load(retries - 1), 3000)
      })
    }
    load(2)
    return () => { active = false; clearTimeout(timer) }
  }, [server, requestId])
  return initial && <Quiet><Suspense fallback={null}><GardenReceipt {...props} initial={initial} /></Suspense></Quiet>
}
