/** 仿教室門口的班級牌 */
export function ClassPlaque({ name, large }: { name: string; large?: boolean }) {
  return (
    <span className={large ? 'plaque plaque-large' : 'plaque'}>
      <span className="plaque-number">{name}</span>
      <span className="plaque-unit">班</span>
    </span>
  )
}
