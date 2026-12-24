import { CalendarCheck, Footprints, GraduationCap, HandHeart, Sprout, Users, type LucideIcon } from 'lucide-react'
import type { BADGES, BadgeId } from '../domain/journey'

const ICONS: Record<BadgeId, LucideIcon> = {
  first_step: Footprints,
  week_one: CalendarCheck,
  commitment: HandHeart,
  growing_teacher: Sprout,
  together: Users,
  mission_complete: GraduationCap,
}

export function Badge({ badge, earned }: { badge: (typeof BADGES)[number]; earned: boolean }) {
  const Icon = ICONS[badge.id]
  return (
    <div className={earned ? 'keepsake earned' : 'keepsake'}>
      <span className="keepsake-icon"><Icon size={26} aria-hidden /></span>
      <p><strong lang="en">{badge.name}</strong><span>{badge.zh}</span></p>
      <small>{earned ? '已獲得' : badge.rule}</small>
    </div>
  )
}

export function Quote({ en, zh }: { en: string; zh: string }) {
  return (
    <figure className="quote">
      <blockquote><p lang="en">{en}</p><p>{zh}</p></blockquote>
    </figure>
  )
}

/** 每個實習日一格 */
export function DaySteps({ day, total }: { day: number; total: number }) {
  return (
    <span className="day-steps" aria-hidden>
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < day ? 'on' : undefined} />)}
    </span>
  )
}
