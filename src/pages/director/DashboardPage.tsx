import { MessageCircle, Pencil } from 'lucide-react'
import { useState } from 'react'
import { ClassPlaque } from '../../components/ClassPlaque'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, countStatus, groupByClass, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatLongDate, toDateString, toTimeString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'
import { AdjustDialog } from './AdjustDialog'
import { ContactDialog } from './ContactDialog'

const FILTERS: AttendanceStatus[] = ['missing', 'gps_issue', 'late', 'pending', 'leave', 'present']

function headline(rows: AttendanceRow[]): string {
  const missing = countStatus(rows, 'missing')
  const issues = countStatus(rows, 'gps_issue')
  const pending = countStatus(rows, 'pending')
  if (missing) return `還有 ${missing} 人未簽到`
  if (issues) return `${issues} 人定位異常待確認`
  if (pending) return `${pending} 人尚待簽到`
  return '今日出勤都已確認'
}

export function DashboardPage() {
  const data = useData()
  const now = useNow()
  const [filter, setFilter] = useState<AttendanceStatus | null>(null)
  const [adjusting, setAdjusting] = useState<AttendanceRow | null>(null)
  const [contactId, setContactId] = useState<string | null>(null)

  const today = toDateString(now)
  const rows = buildRows(data, today, today, now)
  const groups = groupByClass(rows)
    .map((g) => ({ ...g, visible: filter ? g.rows.filter((r) => r.status === filter) : g.rows }))
    .filter((g) => g.visible.length)
  const missing = rows.filter((r) => r.status === 'missing')
  const contactRow = rows.find((r) => r.intern.id === contactId)
  const contactedAt = (id: string) => data.contactLogs.findLast((l) => l.internId === id && l.date === today)?.at

  if (!rows.length) {
    return (
      <div className="page">
        <header className="page-header"><div><p className="date-line">{formatLongDate(today)}</p><h1>今天沒有需要點名的實習生</h1></div></header>
        <p className="empty-line">今天不是實習日，或名冊中沒有在職實習生。可到「設定」調整日期，或到「名冊」新增人員。</p>
      </div>
    )
  }

  const contactButton = (r: AttendanceRow) => (
    <button type="button" className="button contact" onClick={() => setContactId(r.intern.id)} aria-label={`聯繫 ${r.intern.name}`}>
      <MessageCircle size={17} aria-hidden />聯繫
    </button>
  )

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="date-line">{formatLongDate(today)}　<time>{toTimeString(now)}</time></p>
          <h1>{headline(rows)}</h1>
        </div>
        <p className="sync-note">模擬資料，未與其他裝置同步</p>
      </header>

      <div className="status-filters" role="group" aria-label="依狀態篩選">
        <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)}>
          應到 <strong>{rows.length}</strong>
        </button>
        {FILTERS.filter((s) => countStatus(rows, s) || filter === s).map((s) => (
          <button key={s} type="button" className={`status-${s}`} aria-pressed={filter === s} onClick={() => setFilter(filter === s ? null : s)}>
            {STATUS_LABEL[s]} <strong>{countStatus(rows, s)}</strong>
          </button>
        ))}
      </div>

      <div className="dashboard">
        <section aria-labelledby="class-heading">
          <h2 id="class-heading">各班出勤</h2>
          {groups.length === 0 && <p className="empty-line">目前沒有「{filter && STATUS_LABEL[filter]}」的實習生。</p>}
          <ul className="class-board">
            {groups.map((g) => (
              <li key={g.className} className={g.needsAction ? 'class-row needs-action' : 'class-row'}>
                <div className="class-head">
                  <h3><ClassPlaque name={g.className} /></h3>
                  <p>{g.rows.filter((r) => r.status === 'present' || r.status === 'late').length}/{g.rows.length} 到校</p>
                </div>
                <ul className="people">
                  {g.visible.map((r) => (
                    <li key={r.intern.id}>
                      <span className="person-name">{r.intern.name}</span>
                      <span className="person-time">{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '--:--'}</span>
                      <StatusBadge status={r.status} />
                      <span className="person-note">
                        {r.record?.note}
                        {contactedAt(r.intern.id) && ` 已聯繫 ${toTimeString(new Date(contactedAt(r.intern.id)!))}`}
                      </span>
                      <span className="person-action">{(r.status === 'missing' || r.status === 'gps_issue') && contactButton(r)}
                        <button type="button" className="icon-button" onClick={() => setAdjusting(r)} aria-label={`${r.status === 'missing' || r.status === 'pending' ? '補登' : '調整'} ${r.intern.name} 的出勤`} title="補登或調整出勤">
                          <Pencil size={18} aria-hidden />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <p className="hint">實習生免登入簽到，紀錄與定位都不能證明是本人操作。</p>
        </section>

        <aside className="contact-panel" aria-labelledby="contact-heading">
          <h2 id="contact-heading">未簽到，待聯繫</h2>
          {missing.length === 0 ? <p>目前沒有需要聯繫的人。</p> : (
            <ul>
              {missing.map((r) => {
                const at = contactedAt(r.intern.id)
                return (
                  <li key={r.intern.id}>
                    <div>
                      <strong>{r.intern.name}</strong>
                      <span>{r.intern.className} 班{at ? `，${toTimeString(new Date(at))} 已聯繫` : '，尚未聯繫'}</span>
                    </div>
                    {contactButton(r)}
                  </li>
                )
              })}
            </ul>
          )}
        </aside>
      </div>

      {adjusting && <AdjustDialog row={adjusting} onClose={() => setAdjusting(null)} />}
      {contactRow && <ContactDialog row={contactRow} onClose={() => setContactId(null)} />}
    </div>
  )
}
