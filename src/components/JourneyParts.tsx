import { CalendarCheck, Footprints, GraduationCap, HandHeart, Sprout, Users, type LucideIcon } from 'lucide-react'
import { cardFor, type BADGES, type BadgeId } from '../domain/journey'

const ICONS: Record<BadgeId, LucideIcon> = {
  first_step: Footprints,
  week_one: CalendarCheck,
  commitment: HandHeart,
  growing_teacher: Sprout,
  together: Users,
  mission_complete: GraduationCap,
}

export function BadgeIcon({ id, size }: { id: BadgeId; size: number }) {
  const Icon = ICONS[id]
  return <Icon size={size} aria-hidden />
}

export function Badge({ badge, earned }: { badge: (typeof BADGES)[number]; earned: boolean }) {
  return (
    <div className={earned ? 'keepsake earned' : 'keepsake'}>
      <BadgeIcon id={badge.id} size={24} />
      <p><strong lang="en">{badge.name}</strong><span>{badge.zh}</span></p>
      <small>{earned ? '已獲得' : badge.rule}</small>
    </div>
  )
}

/** 解鎖當天的卡片 */
export function DayCard({ day, heading: Heading = 'h2' }: { day: number; heading?: 'h2' | 'h3' }) {
  const { title, en, zh } = cardFor(day)
  return (
    <section className="day-card" aria-label={`第 ${day} 天的卡片`}>
      <p className="day-card-day" lang="en">Day {String(day).padStart(2, '0')}</p>
      <Heading>{title}</Heading>
      <p lang="en">{en}</p>
      <p>{zh}</p>
    </section>
  )
}

/** 簽到後的每日金句，驚嘆號後換行 */
export function Quote({ text }: { text: string }) {
  return <p className="quote">{text.match(/[^！]+！?/g)?.map((line) => <span key={line}>{line}</span>)}</p>
}

/** 整體實習進度依行事曆計算；簽到天數來自這支手機，兩者分開標示 */
export function InternshipProgress({ day, total, keepsakes }: { day: number; total: number; keepsakes: number }) {
  const percent = Math.floor((day / total) * 100)
  return (
    <div className="progress">
      <span className="progress-line" aria-hidden><i style={{ width: `${percent}%` }} /></span>
      <p><span>實習完成度 {percent}%</span><span>剩餘 {total - day} 天</span><span>這支手機簽到 {keepsakes} 天</span></p>
    </div>
  )
}
