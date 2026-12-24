import { CircleCheck, MessageCircle, Pencil } from 'lucide-react'
import { useState } from 'react'
import { ClassPlaque } from '../../components/ClassPlaque'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, groupByClass, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { briefing, CONTACT_LABEL, type Briefing } from '../../domain/briefing'
import { locationText } from '../../domain/geofence'
import { formatLongDate, toDateString, toTimeString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'
import { AdjustDialog } from './AdjustDialog'
import { CloseDayPanel } from './CloseDayPanel'
import { ContactDialog } from './ContactDialog'

type Filter = 'arrived' | AttendanceStatus

const COUNTERS: { key: Filter; label: string; of(b: Briefing): number; optional?: boolean }[] = [
  { key: 'arrived', label: '實到', of: (b) => b.arrived },
  { key: 'present', label: '準時', of: (b) => b.present },
  { key: 'late', label: '遲到', of: (b) => b.late },
  { key: 'missing', label: '未簽到', of: (b) => b.missing },
  { key: 'leave', label: '請假', of: (b) => b.leave },
  { key: 'gps_issue', label: '定位待確認', of: (b) => b.review },
  { key: 'pending', label: '待簽到', of: (b) => b.pending, optional: true },
]

const matches = (r: AttendanceRow, f: Filter) =>
  f === 'arrived' ? r.status === 'present' || r.status === 'late' : r.status === f

function headline(b: Briefing): string {
  if (b.missing) return `還有 ${b.missing} 人未簽到`
  if (b.review) return `${b.review} 人定位待確認`
  if (b.pending) return `${b.pending} 人尚待簽到`
  return b.leave ? '今日出勤都已確認' : '全員到齊'
}

export function DashboardPage() {
  const data = useData()
  const now = useNow()
  const [filter, setFilter] = useState<Filter | null>(null)
  const [adjusting, setAdjusting] = useState<AttendanceRow | null>(null)
  const [contactId, setContactId] = useState<string | null>(null)

  const today = toDateString(now)
  const rows = buildRows(data, today, today, now)
  const day = briefing(rows)
  const groups = groupByClass(rows)
    .map((g) => ({ ...g, visible: filter ? g.rows.filter((r) => matches(r, filter)) : g.rows }))
    .filter((g) => g.visible.length)
  const contactRow = rows.find((r) => r.intern.id === contactId)
  const lastContact = (id: string) => data.contactLogs.findLast((l) => l.internId === id && l.date === today)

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
  const manual = (r: AttendanceRow) => r.status === 'missing' || r.status === 'pending'

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="briefing-label" lang="en">Morning Briefing</p>
          <h1>{headline(day)}</h1>
          <p className="date-line">{formatLongDate(today)}　<time>{toTimeString(now)}</time></p>
        </div>
        <p className="sync-note">模擬資料，未與其他裝置同步</p>
      </header>

      <div className="counters" role="group" aria-label="依狀態篩選">
        <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)}><span>應到</span><strong>{day.expected}</strong></button>
        {COUNTERS.filter((c) => !c.optional || c.of(day) || filter === c.key).map((c) => (
          <button
            key={c.key} type="button" aria-pressed={filter === c.key}
            className={`status-${c.key}${c.of(day) ? '' : ' zero'}`} onClick={() => setFilter(filter === c.key ? null : c.key)}
          ><span>{c.label}</span><strong>{c.of(day)}</strong></button>
        ))}
      </div>

      {day.settled && (
        <p className="all-clear" role="status">
          <CircleCheck size={22} aria-hidden />
          {day.leave ? `除請假 ${day.leave} 人外，其餘 ${day.arrived} 人均已到校。` : `${day.expected} 位實習生全員到齊。`}
        </p>
      )}

      <div className="dashboard">
        <div className="briefing-side">
          {!day.settled && (
            <section className="todo-panel" aria-labelledby="todo-heading">
              <h2 id="todo-heading">待處理事項{day.issues.length > 0 && `（${day.issues.length}）`}</h2>
              {day.issues.length === 0 ? <p>目前沒有異常，尚有 {day.pending} 人待簽到。</p> : (
                <ul>
                  {day.issues.map((r) => {
                    const log = lastContact(r.intern.id)
                    return (
                      <li key={r.intern.id}>
                        <div className="todo-who">
                          <strong>{r.intern.name}</strong><span>{r.intern.className} 班</span><StatusBadge status={r.status} />
                        </div>
                        {r.record && <p>{r.record.checkInAt && `${toTimeString(new Date(r.record.checkInAt))} 簽到，`}{locationText(r.record)}</p>}
                        <p>{log ? `${toTimeString(new Date(log.at))} ${CONTACT_LABEL[log.result]}${log.note ? `：${log.note}` : ''}` : '尚未聯繫'}</p>
                        <div className="todo-actions">
                          {contactButton(r)}
                          <button type="button" className="button secondary" onClick={() => setAdjusting(r)} aria-label={`${manual(r) ? '補登' : '確認'} ${r.intern.name} 的出勤`}>
                            <Pencil size={16} aria-hidden />{manual(r) ? '補登' : '確認出勤'}
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}
          <CloseDayPanel key={today} date={today} rows={rows} day={day} />
        </div>

        <section aria-labelledby="class-heading">
          <h2 id="class-heading">各班出勤</h2>
          {groups.length === 0 && <p className="empty-line">目前沒有「{COUNTERS.find((c) => c.key === filter)?.label}」的實習生。</p>}
          <ul className="class-board">
            {groups.map((g) => (
              <li key={g.className} className={g.needsAction ? 'class-row needs-action' : 'class-row'}>
                <div className="class-head">
                  <h3><ClassPlaque name={g.className} /></h3>
                  <p>{g.rows.filter((r) => matches(r, 'arrived')).length}/{g.rows.length} 到校</p>
                </div>
                <ul className="people">
                  {g.visible.map((r) => (
                    <li key={r.intern.id}>
                      <span className="person-name">{r.intern.name}</span>
                      <span className="person-time">{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '--:--'}</span>
                      <StatusBadge status={r.status} />
                      <span className="person-note">{r.record?.note ?? (r.record && locationText(r.record))}</span>
                      <span className="person-action">
                        <button
                          type="button" className="icon-button" onClick={() => setAdjusting(r)} title="補登或調整出勤"
                          aria-label={`${manual(r) ? '補登' : '調整'} ${r.intern.name} 的出勤（${STATUS_LABEL[r.status]}）`}
                        ><Pencil size={18} aria-hidden /></button>
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <p className="hint">實習生免登入簽到，紀錄與定位都不能證明是本人操作。</p>
        </section>
      </div>

      {adjusting && <AdjustDialog row={adjusting} onClose={() => setAdjusting(null)} />}
      {contactRow && <ContactDialog row={contactRow} onClose={() => setContactId(null)} />}
    </div>
  )
}
