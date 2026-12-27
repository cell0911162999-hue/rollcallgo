import type { ReactNode } from 'react'

/** 一班一行，同班的人並排，名單才能在一頁內看完 */
export function ClassLines<T>({ items, classOf, keyOf, children }: {
  items: T[]
  classOf(item: T): string
  keyOf(item: T): string
  children(item: T): ReactNode
}) {
  const classes = [...new Set(items.map(classOf))].sort()
  return (
    <div className="class-lines">
      {classes.map((c) => (
        <section key={c} aria-label={`${c} 班`}>
          <h3>{c}</h3>
          <ul>{items.filter((i) => classOf(i) === c).map((i) => <li key={keyOf(i)}>{children(i)}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}
