import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { AttendanceRow, ClassGroup } from '../../domain/attendance'

/** 主任停止操作多久後才重新排列 */
const SETTLE_MS = 3000

interface BoardClass {
  className: string
  /** 要顯示的人，依排列順序 */
  ids: string[]
  /** 預設展開；主任手動切換時以手動為準 */
  open: boolean
}

/**
 * 決定班級的排列與預設展開。狀態、顏色與人數由呼叫端即時更新，
 * 只有會移動畫面的部分在操作面板開啟、捲動或觸控期間暫緩，停手後才套用。
 * viewKey 改變（換日期、換篩選、名冊異動）時立即重排。
 */
export function useBoardLayout({ groups, viewKey, filtered, matches, hold, board }: {
  groups: ClassGroup[]
  viewKey: string
  filtered: boolean
  matches(row: AttendanceRow): boolean
  hold: boolean
  board: RefObject<HTMLElement | null>
}): BoardClass[] {
  const lastInteraction = useRef(0)
  const held = useRef<{ key: string; classes: BoardClass[] } | null>(null)

  useEffect(() => {
    const touch = () => { lastInteraction.current = Date.now() }
    const events = ['pointerdown', 'touchmove', 'wheel', 'scroll', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    return () => events.forEach((e) => window.removeEventListener(e, touch))
  }, [])

  const busy = hold || Date.now() - lastInteraction.current < SETTLE_MS
  if (held.current?.key !== viewKey || !busy) {
    held.current = {
      key: viewKey,
      classes: groups
        .map((g) => ({ className: g.className, open: filtered, ids: g.rows.filter(matches).map((r) => r.intern.id) }))
        .filter((c) => c.ids.length),
    }
  }
  const { classes } = held.current

  // 重新排列時，讓正在看的卡片留在原位，其他卡片以動畫移動
  const previous = useRef<{ key: string; signature: string; places: Map<string, { top: number; left: number; bottom: number }> } | null>(null)
  const signature = JSON.stringify(classes)
  useLayoutEffect(() => {
    const el = board.current
    if (!el) return
    const cards = [...el.querySelectorAll<HTMLElement>('[data-class]')]
    // 標題與展開的名單是同一格的前後兩個元素
    const places = new Map(cards.map((c) => {
      const people = c.nextElementSibling as HTMLElement
      const last = people.hidden ? c : people
      return [c.dataset.class!, { top: c.offsetTop, left: c.offsetLeft, bottom: last.offsetTop + last.offsetHeight }]
    }))
    const before = previous.current
    previous.current = { key: viewKey, signature, places }
    if (!before || before.key !== viewKey || before.signature === signature) return

    const viewTop = -el.getBoundingClientRect().top
    if (viewTop > 0) {
      const anchor = cards.find((c) => (before.places.get(c.dataset.class!)?.bottom ?? 0) > viewTop + 120
        && (before.places.get(c.dataset.class!)?.top ?? Infinity) <= viewTop + 120)?.dataset.class
      if (anchor) window.scrollBy(0, places.get(anchor)!.top - before.places.get(anchor)!.top)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const card of cards) {
      const from = before.places.get(card.dataset.class!)
      const to = places.get(card.dataset.class!)!
      if (from && (from.top !== to.top || from.left !== to.left)) {
        for (const part of card.parentElement!.children) part.animate(
          [{ transform: `translate(${part === card ? from.left - to.left : 0}px, ${from.top - to.top}px)` }, { transform: 'none' }],
          { duration: 320, easing: 'ease-out' },
        )
      }
    }
  })

  return classes
}
