import { Annoyed, Frown, Laugh, Meh, Smile, type LucideIcon } from 'lucide-react'
import type { MoodScore } from '../domain/mood'

const ICONS: Record<MoodScore, LucideIcon> = { 5: Laugh, 4: Smile, 3: Meh, 2: Annoyed, 1: Frown }

/** 心情臉譜。顏色與出勤狀態色分開，且一律搭配文字 */
export function Face({ score, size }: { score: MoodScore; size: number }) {
  const Icon = ICONS[score]
  return <Icon className={`mood-${score}`} size={size} strokeWidth={1.75} aria-hidden />
}
