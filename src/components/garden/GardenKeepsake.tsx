import { useEffect, useRef, useState } from 'react'
import type { FlowerId, GardenView } from '../../domain/garden'
import { downloadBlob, svgToPng } from '../../services/gardenExport'
import { GardenArt } from './GardenScene'

const FONT = "system-ui, -apple-system, 'PingFang TC', 'Noto Sans TC', 'Noto Sans CJK TC', sans-serif"

/** 紀念圖 1080 × 1440。只有學校、日期與花園，不含姓名、班級、人數或出勤 */
export function GardenKeepsake({ view, species, school, period, mark }: {
  view: GardenView; species: FlowerId[]; school: string; period: string
  /** 非正式環境的標示 */
  mark?: string
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [png, setPng] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(() => () => { if (png) URL.revokeObjectURL(png) }, [png])

  async function save() {
    setState('busy')
    try {
      const blob = await svgToPng(svg.current!, 1080, 1440)
      setPng(URL.createObjectURL(blob))
      downloadBlob(blob, 'our-little-garden.png')
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  return (
    <div className="keepsake-card">
      <svg ref={svg} viewBox="0 0 1080 1440" role="img" aria-label={`紀念圖：Our Little Garden，${school}，${period}`} style={png ? { display: 'none' } : undefined} fontFamily={FONT} textAnchor="middle">
        <rect width={1080} height={1440} fill="#FAF9F2" />
        <text x={540} y={150} fontSize={76} fontWeight={600} fill="#164E63">Our Little Garden</text>
        <text x={540} y={214} fontSize={36} fill="#5B6B60">我們的實習花園</text>
        <svg x={60} y={270} width={960} height={880} viewBox="0 0 360 330"><defs><clipPath id="garden-round"><rect width={360} height={330} rx={18} /></clipPath></defs><g clipPath="url(#garden-round)"><GardenArt view={view} species={species} /></g></svg>
        <text x={540} y={1232} fontSize={40} fontWeight={600} fill="#202C2D">Different flowers, one garden.</text>
        <text x={540} y={1288} fontSize={36} fill="#202C2D">各自盛開，共同成長。</text>
        <text x={540} y={1364} fontSize={28} fill="#64748B">{school}　{period}</text>
        {mark && <text x={540} y={1408} fontSize={24} fill="#64748B">{mark}</text>}
      </svg>
      {png && <img src={png} alt={`紀念圖：Our Little Garden，${school}，${period}`} width={1080} height={1440} />}
      <button type="button" className="button primary large" disabled={state === 'busy'} onClick={() => void save()}>{state === 'busy' ? '製作中' : '儲存紀念圖片'}</button>
      <p className="hint" role="status">{state === 'failed' ? '圖片沒有製作完成，可以直接截圖保存。' : png ? '沒有自動下載時，長按上方圖片就能儲存。' : '圖片在這台裝置上製作，不會上傳。'}</p>
    </div>
  )
}
