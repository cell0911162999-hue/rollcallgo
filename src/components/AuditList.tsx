import { formatShortDate, toDateString, toTimeString } from '../domain/time'
import type { AuditEntry } from '../domain/types'

/** nameOf 由呼叫端以現有名冊查出；紀錄本身不含姓名 */
export const AuditList = ({ entries, nameOf }: { entries: AuditEntry[]; nameOf?(internId: string): string }) => (
  <ol className="audit-list">
    {entries.map((a) => (
      <li key={a.id}>
        <p>{[nameOf && a.internId && nameOf(a.internId), nameOf && a.date && formatShortDate(a.date), a.item].filter(Boolean).join(' ')}</p>
        <small><time dateTime={a.at}>{formatShortDate(toDateString(new Date(a.at)))} {toTimeString(new Date(a.at))}</time>{` · ${a.actor}`}{a.reason && ` · ${a.reason}`}</small>
      </li>
    ))}
  </ol>
)
