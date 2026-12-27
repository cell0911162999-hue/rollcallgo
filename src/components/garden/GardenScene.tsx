import type { ReactNode } from 'react'
import { gardenPlots, type Decoration, type FlowerId, type GardenView } from '../../domain/garden'
import { Plant } from './PlantIllustration'

/** 彩蛋。原點為物件中心或底部中央 */
const ART: Record<Exclude<Decoration, 'rainbow'>, { x: number; y: number; art: ReactNode }> = {
  butterfly: {
    x: 112, y: 84, art: (
      <g transform="rotate(-14)">
        <ellipse cx={-7} cy={-5} rx={7.5} ry={6.5} fill="#F4C95D" /><ellipse cx={7} cy={-5} rx={7.5} ry={6.5} fill="#F4C95D" />
        <ellipse cx={-5} cy={5} rx={5} ry={4.5} fill="#F4A6B8" /><ellipse cx={5} cy={5} rx={5} ry={4.5} fill="#F4A6B8" />
        <path d="M0 -8V8M0 -8L-4 -13M0 -8L4 -13" stroke="#6B5748" strokeWidth={2} strokeLinecap="round" />
      </g>
    ),
  },
  bee: {
    x: 250, y: 88, art: (
      <g transform="rotate(8)">
        <ellipse cx={-3} cy={-8} rx={5} ry={7} fill="#DDECF6" transform="rotate(-24 -3 -8)" /><ellipse cx={5} cy={-8} rx={5} ry={7} fill="#DDECF6" transform="rotate(20 5 -8)" />
        <ellipse rx={11} ry={8} fill="#F4C95D" /><path d="M-3 -7.6V7.6M3.5 -7.4V7.4" stroke="#6B5748" strokeWidth={3} />
        <circle cx={-7.5} cy={-1.5} r={1.3} fill="#4B3A42" />
      </g>
    ),
  },
  bench: {
    x: 297, y: 150, art: (
      <g>
        <path d="M-19 -9V0M19 -9V0" stroke="#9A7B5C" strokeWidth={3.5} strokeLinecap="round" />
        <path d="M-23 -21H23M-23 -10H23" stroke="#BE9A73" strokeWidth={5.5} strokeLinecap="round" /><path d="M-15 -21V-10M15 -21V-10" stroke="#9A7B5C" strokeWidth={3} />
      </g>
    ),
  },
  bird: {
    x: 297, y: 119, art: (
      <g>
        <path d="M-12 0C-12 -9 -4 -13 3 -11C10 -9 12 -3 10 3C7 10 -9 11 -12 0Z" fill="#92B7E4" /><path d="M9 1L19 -4L16 5Z" fill="#6F9BD0" />
        <path d="M-1 -2C5 -3 8 1 6 5C1 6 -2 3 -1 -2Z" fill="#6F9BD0" /><path d="M-12 -2L-18 0L-11 2Z" fill="#F0A94B" /><circle cx={-6} cy={-4} r={1.5} fill="#3B3540" />
      </g>
    ),
  },
  ladybug: {
    x: 180, y: 320, art: (
      <g>
        <circle cx={-9} cy={-3} r={4} fill="#4B3A42" /><path d="M-9 0A9 9 0 0 1 9 0Z" fill="#E5786A" /><path d="M0 -9V0" stroke="#4B3A42" strokeWidth={1.4} />
        <circle cx={-4} cy={-3.5} r={1.6} fill="#4B3A42" /><circle cx={4.5} cy={-3.5} r={1.6} fill="#4B3A42" />
      </g>
    ),
  },
  sign: {
    x: 62, y: 141, art: (
      <g>
        <path d="M0 -10V14" stroke="#9A7B5C" strokeWidth={5} strokeLinecap="round" />
        <rect x={-34} y={-38} width={68} height={29} rx={7} fill="#D9BC93" stroke="#BE9A73" strokeWidth={2} />
        <text textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#5C4633" fontFamily="system-ui, sans-serif"><tspan x={0} y={-26}>Our Little</tspan><tspan x={0} y={-14.5}>Garden</tspan></text>
      </g>
    ),
  },
}

const Cloud = ({ x, y, scale }: { x: number; y: number; scale: number }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} fill="#fff"><circle cx={-15} r={10} /><circle cy={-6} r={14} /><circle cx={16} cy={-1} r={11} /><rect x={-25} y={-2} width={52} height={12} rx={6} /></g>
)

/** 花圃本體，畫布 360 × 330，可單獨使用或放進紀念圖 */
export function GardenArt({ view, species }: { view: GardenView; species: FlowerId[] }) {
  const has = (d: Decoration) => view.decorations.includes(d)
  const { stage } = view
  return (
    <g>
      <rect width={360} height={330} fill="#EFF6F6" />
      {has('rainbow') && (
        <g fill="none" strokeWidth={8}>
          {['#F2B3A7', '#F6D994', '#BFDDB0', '#AFCFEA', '#CDBDE6'].map((c, i) => <path key={c} d={`M${92 + i * 8} 170A${88 - i * 8} ${88 - i * 8} 0 0 1 ${268 - i * 8} 170`} stroke={c} />)}
        </g>
      )}
      <Cloud x={66} y={48} scale={1} /><Cloud x={292} y={66} scale={0.82} /><Cloud x={186} y={32} scale={0.55} />
      <path d="M0 164C60 128 130 134 186 158C236 130 306 126 360 150V330H0Z" fill="#CFE2BC" />
      <path d="M0 182C80 156 150 170 214 173C276 160 324 162 360 174V330H0Z" fill="#DCEBCB" />
      <path d="M0 330V296C90 282 250 286 360 298V330Z" fill="#D0E3BB" />
      {(['bench', 'sign', 'bird'] as const).filter(has).map((d) => <g key={d} transform={`translate(${ART[d].x} ${ART[d].y})`}>{ART[d].art}</g>)}
      {gardenPlots(species).map(({ flower, x, y, scale }) => (
        <g key={`${x}-${y}`} transform={`translate(${x - 48 * scale} ${y - 104 * scale}) scale(${scale})`}>
          {stage ? <Plant flower={flower} stage={stage} /> : <ellipse cx={48} cy={104} rx={24} ry={6.5} fill="#CBB597" />}
        </g>
      ))}
      {(['butterfly', 'bee', 'ladybug'] as const).filter(has).map((d) => <g key={d} transform={`translate(${ART[d].x} ${ART[d].y})`}>{ART[d].art}</g>)}
    </g>
  )
}

export function GardenScene({ view, species, label }: { view: GardenView; species: FlowerId[]; label: string }) {
  return <svg className="garden-scene" viewBox="0 0 360 330" role="img" aria-label={label}><GardenArt view={view} species={species} /></svg>
}
