import type { ReactNode } from 'react'
import type { FlowerId, StageId } from '../../domain/garden'

/**
 * 原創幾何花朵。畫布一律 96 × 112、地面在 y = 104，花心在 (48, 38)。
 * 只用屬性設定顏色，不依賴 CSS，匯出圖片時才不會遺失樣式。
 */
const GREEN = '#77996B'
const GREEN_DARK = '#5F8055'
const SOIL = '#CBB597'
const SOIL_DARK = '#B39B7B'

/** main 花瓣、shade 輪廓與暗部、core 花心 */
const COLORS: Record<FlowerId, { main: string; shade: string; core: string }> = {
  sunflower: { main: '#F4C95D', shade: '#DDA938', core: '#8A5A3C' },
  tulip: { main: '#F4A6B8', shade: '#DE7F96', core: '#F9C6D1' },
  daisy: { main: '#FFFDF6', shade: '#DCCB9B', core: '#F4C95D' },
  lavender: { main: '#B9A3DD', shade: '#957CC2', core: '#D3C4EC' },
  cosmos: { main: '#EE91AF', shade: '#D56C8F', core: '#F6CF6B' },
  hydrangea: { main: '#99C7EC', shade: '#6FA5D2', core: '#C5B8EA' },
  forget_me_not: { main: '#92B7E4', shade: '#6490C8', core: '#F6D978' },
  poppy: { main: '#ED8D79', shade: '#D06A56', core: '#4B3A42' },
}

const at = (x: number, y: number, scale = 1, rotate = 0) => `translate(${x} ${y}) rotate(${rotate}) scale(${scale})`
const ring = (n: number, start = 0) => Array.from({ length: n }, (_, i) => start + (360 / n) * i)

function Leaf({ x, y, scale = 1, left = false, tilt = 0 }: { x: number; y: number; scale?: number; left?: boolean; tilt?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${left ? -scale : scale} ${scale}) rotate(${-tilt})`}>
      <path d="M0 0C3 -11 15 -16 27 -10C22 1 10 5 0 0Z" fill={GREEN} />
      <path d="M4 -2C10 -6 15 -8 21 -8" fill="none" stroke={GREEN_DARK} strokeWidth={1.4} strokeLinecap="round" />
    </g>
  )
}

const Stem = ({ d, width = 4.5 }: { d: string; width?: number }) =>
  <path d={d} fill="none" stroke={GREEN} strokeWidth={width} strokeLinecap="round" />

/** 花瓣一律由原點往上畫，再旋轉到各個角度 */
const Petals = ({ angles, children }: { angles: number[]; children: ReactNode }) =>
  <>{angles.map((a) => <g key={a} transform={`rotate(${a})`}>{children}</g>)}</>

/** 五瓣小花，用於勿忘我 */
function Floret({ x, y, r, id }: { x: number; y: number; r: number; id: FlowerId }) {
  const c = COLORS[id]
  return (
    <g transform={at(x, y)}>
      <Petals angles={ring(5)}><circle cy={-r * 0.62} r={r * 0.5} fill={c.main} stroke={c.shade} strokeWidth={1} /></Petals>
      <circle r={r * 0.42} fill="#fff" /><circle r={r * 0.26} fill={c.core} />
    </g>
  )
}

/** 四瓣小花，用於繡球花 */
function Cross({ x, y, r, fill, stroke, turn }: { x: number; y: number; r: number; fill: string; stroke: string; turn: number }) {
  return (
    <g transform={at(x, y, 1, turn)}>
      <Petals angles={ring(4)}><circle cy={-r * 0.55} r={r * 0.52} fill={fill} stroke={stroke} strokeWidth={0.9} /></Petals>
      <circle r={r * 0.2} fill="#fff" />
    </g>
  )
}

/** 薰衣草花穗：由下往上漸小的成對圓瓣 */
function Spike({ x, y, scale, rows, tilt = 0 }: { x: number; y: number; scale: number; rows: number; tilt?: number }) {
  const c = COLORS.lavender
  return (
    <g transform={at(x, y, scale, tilt)}>
      {Array.from({ length: rows }, (_, i) => {
        const r = 6.4 - i * 0.55
        return (
          <g key={i} transform={at(0, -i * 8.4)}>
            <circle cx={-r * 0.95} r={r} fill={c.main} stroke={c.shade} strokeWidth={1} />
            <circle cx={r * 0.95} r={r} fill={c.main} stroke={c.shade} strokeWidth={1} />
            <circle cy={-2} r={r * 0.75} fill={c.core} />
          </g>
        )
      })}
      <circle cy={-rows * 8.4 + 1} r={3.6} fill={c.main} stroke={c.shade} strokeWidth={1} />
    </g>
  )
}

const SUNFLOWER_PETAL = 'M0 -10C-9 -15 -8 -28 0 -31C8 -28 9 -15 0 -10Z'
const DAISY_PETAL = 'M0 -5C-13 -10 -13 -31 0 -32C13 -31 13 -10 0 -5Z'
/** 寬瓣，前緣有兩個小缺口 */
const COSMOS_PETAL = 'M0 -3C-7 -10 -14 -23 -10 -30Q-7 -33 -4 -29.5Q0 -34 4 -29.5Q7 -33 10 -30C14 -23 7 -10 0 -3Z'
const POPPY_PETAL = 'M0 0C-24 -3 -28 -24 -16 -31C-9 -35 -4 -31 0 -32C4 -31 9 -35 16 -31C28 -24 24 -3 0 0Z'

const HYDRANGEA: [number, number][] = [[0, -20], [-15, -14], [15, -14], [-22, 0], [22, 0], [-8, -6], [8, -6], [0, 6], [-15, 10], [15, 10], [0, 18]]
const FORGET: [number, number, number][] = [[48, 22, 15], [25, 33, 14], [71, 33, 14], [38, 49, 13.5], [61, 50, 13.5]]

const outline = (id: FlowerId, width = 1.6) => ({ fill: COLORS[id].main, stroke: COLORS[id].shade, strokeWidth: width, strokeLinejoin: 'round' as const })

const BLOOM: Record<FlowerId, () => ReactNode> = {
  sunflower: () => (
    <g transform={at(48, 38)}>
      <Petals angles={ring(12, 15)}><path d={SUNFLOWER_PETAL} {...outline('sunflower')} fill={COLORS.sunflower.shade} strokeWidth={0} /></Petals>
      <Petals angles={ring(12)}><path d={SUNFLOWER_PETAL} {...outline('sunflower', 1.2)} /></Petals>
      <circle r={14.5} fill={COLORS.sunflower.core} />
      <circle r={9.5} fill="none" stroke="#B07F58" strokeWidth={2.4} strokeLinecap="round" strokeDasharray="0 5.97" />
      <circle r={4} fill="none" stroke="#B07F58" strokeWidth={2.4} strokeLinecap="round" strokeDasharray="0 6.28" />
    </g>
  ),
  tulip: () => (
    <g>
      <path d="M48 8C62 16 66 36 60 56H36C30 36 34 16 48 8Z" {...outline('tulip')} fill={COLORS.tulip.core} />
      <path d="M22 17C37 20 48 34 49 64C31 66 19 50 22 17Z" {...outline('tulip')} />
      <path d="M74 17C59 20 48 34 47 64C65 66 77 50 74 17Z" {...outline('tulip')} />
    </g>
  ),
  daisy: () => (
    <g transform={at(48, 38)}>
      <Petals angles={ring(6)}><path d={DAISY_PETAL} {...outline('daisy')} /></Petals>
      <circle r={10} fill={COLORS.daisy.core} stroke="#DDA938" strokeWidth={1.6} />
    </g>
  ),
  lavender: () => (
    <g>
      <Spike x={27} y={60} scale={0.82} rows={5} tilt={-14} />
      <Spike x={69} y={60} scale={0.82} rows={5} tilt={14} />
      <Spike x={48} y={62} scale={1.05} rows={6} />
    </g>
  ),
  cosmos: () => (
    <g transform={at(48, 38)}>
      <Petals angles={ring(8)}><path d={COSMOS_PETAL} {...outline('cosmos', 1.4)} /></Petals>
      <Petals angles={ring(8)}><path d="M0 -12V-19" stroke={COLORS.cosmos.shade} strokeWidth={1.4} strokeLinecap="round" /></Petals>
      <circle r={6.5} fill={COLORS.cosmos.core} stroke="#DDA938" strokeWidth={1.4} />
    </g>
  ),
  hydrangea: () => (
    <g transform={at(48, 38)}>
      <ellipse rx={30} ry={27} fill={COLORS.hydrangea.shade} />
      {HYDRANGEA.map(([x, y], i) => (
        <Cross key={i} x={x} y={y} r={10.5} turn={i * 25} fill={i % 3 === 1 ? COLORS.hydrangea.core : COLORS.hydrangea.main} stroke={i % 3 === 1 ? '#9E8CD0' : COLORS.hydrangea.shade} />
      ))}
    </g>
  ),
  forget_me_not: () => <g>{FORGET.map(([x, y, r]) => <Floret key={x} x={x} y={y} r={r} id="forget_me_not" />)}</g>,
  poppy: () => (
    <g transform={at(48, 38)}>
      <Petals angles={[0, 180]}><path d={POPPY_PETAL} {...outline('poppy')} fill="#E27B67" /></Petals>
      <Petals angles={[90, 270]}><path d={POPPY_PETAL} {...outline('poppy')} /></Petals>
      <circle r={12} fill="none" stroke={COLORS.poppy.core} strokeWidth={2.6} strokeLinecap="round" strokeDasharray="0 6.28" />
      <circle r={7} fill={COLORS.poppy.core} /><circle r={2.6} fill="#A9C08F" />
    </g>
  ),
}

/** 半開：花瓣從花萼向上展開 */
const Calyx = ({ y = 52 }: { y?: number }) => <path d={`M37 ${y - 5}C38 ${y + 7} 58 ${y + 7} 59 ${y - 5}C54 ${y - 1} 42 ${y - 1} 37 ${y - 5}Z`} fill={GREEN} />
const Fan = ({ angles, d, id, scale }: { angles: number[]; d: string; id: FlowerId; scale: number }) => (
  <g transform={at(48, 54, scale)}><Petals angles={angles}><path d={d} {...outline(id)} /></Petals></g>
)

const OPENING: Record<FlowerId, () => ReactNode> = {
  sunflower: () => <><Fan id="sunflower" d={SUNFLOWER_PETAL} scale={1.1} angles={[-72, 72, -48, 48, -24, 24, 0]} /><path d="M36 54A12 12 0 0 1 60 54Z" fill={COLORS.sunflower.core} /><Calyx y={54} /></>,
  tulip: () => (
    <g>
      <path d="M48 20C58 26 60 40 56 58H40C36 40 38 26 48 20Z" {...outline('tulip')} fill={COLORS.tulip.core} />
      <path d="M34 25C44 30 49 42 49 64C34 64 29 46 34 25Z" {...outline('tulip')} />
      <path d="M62 25C52 30 47 42 47 64C62 64 67 46 62 25Z" {...outline('tulip')} />
    </g>
  ),
  daisy: () => <><Fan id="daisy" d={DAISY_PETAL} scale={0.92} angles={[-58, 58, -28, 28, 0]} /><path d="M40 53A8 8 0 0 1 56 53Z" fill={COLORS.daisy.core} /><Calyx y={54} /></>,
  lavender: () => <><Spike x={30} y={62} scale={0.62} rows={3} tilt={-14} /><Spike x={66} y={62} scale={0.62} rows={3} tilt={14} /><Spike x={48} y={62} scale={0.82} rows={5} /></>,
  cosmos: () => <><Fan id="cosmos" d={COSMOS_PETAL} scale={0.92} angles={[-60, 60, -30, 30, 0]} /><Calyx y={54} /></>,
  hydrangea: () => (
    <g transform={at(48, 44, 0.72)}>
      <ellipse rx={30} ry={26} fill="#A9C5A0" />
      {HYDRANGEA.map(([x, y], i) => i % 2
        ? <circle key={i} cx={x} cy={y} r={5.5} fill="#C9DDBB" />
        : <Cross key={i} x={x} y={y} r={10.5} turn={i * 25} fill={COLORS.hydrangea.main} stroke={COLORS.hydrangea.shade} />)}
    </g>
  ),
  forget_me_not: () => (
    <g>
      <Floret x={48} y={30} r={12.5} id="forget_me_not" /><Floret x={63} y={50} r={11.5} id="forget_me_not" />
      {[[28, 38], [68, 34], [37, 52]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={4.5} {...outline('forget_me_not', 1.2)} />)}
    </g>
  ),
  poppy: () => <><Fan id="poppy" d={POPPY_PETAL} scale={0.88} angles={[-42, 42, 0]} /><Calyx y={54} /></>,
}

function Bud({ id }: { id: FlowerId }) {
  if (id === 'lavender') return <Spike x={48} y={62} scale={0.62} rows={4} />
  if (id === 'hydrangea') {
    return (
      <g transform={at(48, 50, 0.5)}>
        <ellipse rx={28} ry={23} fill="#A9C5A0" />
        {HYDRANGEA.map(([x, y], i) => <circle key={i} cx={x * 0.9} cy={y * 0.85} r={6} fill={i % 2 ? '#C9DDBB' : '#DDEBCF'} />)}
      </g>
    )
  }
  if (id === 'forget_me_not') return <g>{[[48, 38, 6], [31, 46, 5], [65, 46, 5]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} {...outline(id, 1.2)} />)}</g>
  // 圓花與長花的花苞比例不同
  const wide = id === 'sunflower' || id === 'cosmos' ? 13 : id === 'tulip' ? 10 : 11
  const top = id === 'tulip' ? 24 : 30
  return (
    <g>
      <path d={`M48 ${top}C${48 + wide} ${top + 6} ${48 + wide} 56 48 59C${48 - wide} 56 ${48 - wide} ${top + 6} 48 ${top}Z`} {...outline(id)} />
      <path d={`M${48 - wide} 44C${46 - wide / 2} 47 ${47} 51 48 45C49 51 ${50 + wide / 2} 47 ${48 + wide} 44C${49 + wide} 64 ${47 - wide} 64 ${48 - wide} 44Z`} fill={GREEN} />
    </g>
  )
}

/** 成熟植株的莖葉，依花種略有不同 */
function Body({ id, small }: { id: FlowerId; small?: boolean }) {
  if (id === 'tulip') {
    return (
      <>
        <Stem d="M48 104V58" />
        <path d="M47 104C32 100 22 84 23 66C36 73 46 86 49 104Z" fill={GREEN} />
        <path d="M49 104C64 100 74 86 73 70C61 76 51 88 47 104Z" fill={GREEN_DARK} />
      </>
    )
  }
  if (id === 'lavender') {
    return <>{!small && <><Stem d="M48 104C44 88 34 76 28 60" width={3.2} /><Stem d="M48 104C52 88 62 76 68 60" width={3.2} /></>}<Stem d="M48 104V56" width={3.6} /><Leaf x={47} y={99} left scale={0.8} tilt={16} /><Leaf x={49} y={99} scale={0.8} tilt={16} /></>
  }
  if (id === 'forget_me_not') {
    return <><Stem d="M48 104V32" width={3.4} /><Stem d="M48 78C40 68 32 60 28 42" width={3} /><Stem d="M48 78C56 68 64 60 68 42" width={3} /><Leaf x={47} y={95} left scale={0.8} /><Leaf x={49} y={90} scale={0.8} /></>
  }
  return <><Stem d="M48 104V54" /><Leaf x={47} y={92} left /><Leaf x={49} y={84} scale={0.92} /></>
}

function Growth({ id, stage }: { id: FlowerId; stage: StageId }) {
  switch (stage) {
    case 'seed': return <g transform={at(48, 93, 1, 18)}><path d="M0 -10C8 -4 8 6 0 9C-8 6 -8 -4 0 -10Z" fill="#9A6B47" /><path d="M-2 -4C-4 -1 -4 2 -3 4" fill="none" stroke="#C79A74" strokeWidth={1.8} strokeLinecap="round" /></g>
    case 'sprout': return <><Stem d="M48 104C48 96 45 92 48 84" /><Leaf x={48} y={85} left scale={0.72} tilt={10} /><Leaf x={48} y={85} scale={0.72} tilt={10} /></>
    case 'seedling': return <><Stem d="M48 104V72" /><Leaf x={47} y={92} left scale={0.8} /><Leaf x={48} y={74} left scale={0.78} tilt={14} /><Leaf x={48} y={74} scale={0.78} tilt={14} /></>
    case 'growing': return <><Stem d="M48 104V50" /><Leaf x={47} y={95} left scale={0.95} /><Leaf x={49} y={86} scale={0.95} /><Leaf x={47} y={73} left scale={0.8} /><Leaf x={48} y={53} left scale={0.62} tilt={22} /><Leaf x={48} y={53} scale={0.62} tilt={22} /></>
    case 'bud': return <><Body id={id} small /><Bud id={id} /></>
    case 'opening': return <><Body id={id} />{OPENING[id]()}</>
    case 'bloom': return <><Body id={id} />{BLOOM[id]()}</>
  }
}

/** 可放進任何 SVG 的植株，原點在畫布左上角 */
export function Plant({ flower, stage, className }: { flower: FlowerId; stage: StageId; className?: string }) {
  return (
    <g>
      <ellipse cx={48} cy={104} rx={24} ry={6.5} fill={SOIL} />
      <ellipse cx={48} cy={102.6} rx={13} ry={3} fill={SOIL_DARK} opacity={0.55} />
      <g className={className}><Growth id={flower} stage={stage} /></g>
    </g>
  )
}

/** 小尺寸顯示時放大還很矮的植株 */
const CLOSE_UP: Partial<Record<StageId, string>> = { seed: '20 60 56 56', sprout: '20 60 56 56', seedling: '14 48 68 66' }

export function PlantIllustration({ flower, stage, label, watering = false, small = false }: {
  flower: FlowerId; stage: StageId; label?: string; watering?: boolean; small?: boolean
}) {
  return (
    <svg className="plant" viewBox={(small && CLOSE_UP[stage]) || '0 0 96 112'} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <Plant flower={flower} stage={stage} className={watering ? 'plant-sway' : undefined} />
      {watering && (
        <g className="water-drops" fill="#8CC4E8">
          {[26, 41, 56, 71].map((x) => <path key={x} d={`M${x} 4c4 5 5 7 5 9a5 5 0 0 1-10 0c0-2 1-4 5-9Z`} />)}
        </g>
      )}
    </svg>
  )
}
