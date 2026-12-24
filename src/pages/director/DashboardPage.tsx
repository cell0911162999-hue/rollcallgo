import { ChevronDown, CircleAlert, CircleCheck, MessageCircle, RefreshCw, Users, WifiOff } from 'lucide-react'
import { useRef, useState } from 'react'
import { STATUS_ICON } from '../../components/StatusBadge'
import { buildRows, classState, groupByClass, internshipDays, STATUS_LABEL, STATUSES, type AttendanceRow } from '../../domain/attendance'
import { briefing, CONTACT_LABEL, type Briefing } from '../../domain/briefing'
import { dayLabel } from '../../domain/journey'
import { formatLongDate, formatShortDate, toDateString, toTimeString, toTimeWithSeconds } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useApp, useData, useNow } from '../../state/AppState'
import { CloseDayPanel } from './CloseDayPanel'
import { PersonSheet } from './PersonSheet'
import { useBoardLayout } from './useBoardLayout'

type Filter = AttendanceStatus | null

const FILTERS: Filter[] = [null, 'missing', 'present', 'leave', 'absent']

/** 最多一位小數，例如 62.5 */
const rate = (day: Briefing) => Math.round((day.present / day.expected) * 1000) / 10

function LiveStatus() {
  const { live } = useApp()
  if (live.connected) {
    return (
      <p className="live" role="status">
        <i aria-hidden />模擬同步中
        {live.updatedAt && <span className="live-time" aria-live="off">更新 {toTimeWithSeconds(live.updatedAt)}</span>}
      </p>
    )
  }
  return (
    <div className="live-off" role="status">
      <WifiOff size={18} aria-hidden />
      <p><strong>連線中斷，畫面可能不是最新</strong>{live.updatedAt && <span>最後更新 {toTimeWithSeconds(live.updatedAt)}</span>}</p>
      <button type="button" className="button secondary" onClick={() => void live.reconnect()}><RefreshCw size={16} aria-hidden />重新連線</button>
    </div>
  )
}

function Complete({ day }: { day: Briefing }) {
  const all = day.present === day.expected
  return (
    <div className="complete">
      <CircleCheck size={30} aria-hidden />
      <div>
        <p lang="en">{all ? 'All Present!' : 'Attendance Complete!'}</p>
        <h2>{all ? '今日全到！' : '今日出勤確認完成。'}</h2>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const data = useData()
  const now = useNow()
  const [filter, setFilter] = useState<Filter>(null)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<{ id: string; view: 'main' | 'contact' } | null>(null)
  const board = useRef<HTMLUListElement>(null)
  const boardSection = useRef<HTMLElement>(null)

  const today = toDateString(now)
  const rows = buildRows(data, today, today, now)
  const day = briefing(rows)
  const byId = new Map(rows.map((r) => [r.intern.id, r]))
  const groups = groupByClass(rows)
  const layout = useBoardLayout({
    groups, board, filtered: filter !== null, hold: selected !== null,
    viewKey: `${today}|${filter}|${rows.map((r) => r.intern.id + r.intern.className).join()}`,
    matches: (r) => !filter || r.status === filter,
  })
  const missing = groups.flatMap((g) => g.rows).filter((r) => r.status === 'missing')
  const selectedRow = selected && byId.get(selected.id)

  if (!rows.length) {
    return (
      <div className="page">
        <header className="page-header"><div><p className="date-line">{formatLongDate(today)}</p><h2>今天沒有需要點名的實習生</h2></div></header>
        <p className="empty-line">今天不是實習日，或名冊中沒有在職實習生。可到「系統設定」調整日期，或到「實習名冊」新增人員。</p>
      </div>
    )
  }

  function applyFilter(next: Filter) {
    setFilter(next)
    // 從固定列點選時可能已捲過班級列表，帶回列表開頭
    const section = boardSection.current
    if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView()
  }

  const days = internshipDays(data.settings)
  const stat = (s: Filter, className = '') => {
    const done = s === 'missing' && day.missing === 0
    const Icon = !s ? Users : done ? CircleCheck : STATUS_ICON[s]
    return (
      <button
        type="button" className={`${!s ? '' : done ? 'status-present is-done key' : `status-${s}`}${s === 'missing' && !done ? ' key' : ''} ${className}`}
        aria-pressed={filter === s} onClick={() => applyFilter(filter === s ? null : s)}
      ><strong>{s ? day[s] : day.expected}</strong><span><Icon size={16} aria-hidden />{s ? STATUS_LABEL[s] : '應到'}</span></button>
    )
  }

  const contactText = (r: AttendanceRow) => {
    const log = data.contactLogs.findLast((l) => l.internId === r.intern.id && l.date === today)
    return log ? `${toTimeString(new Date(log.at))} ${CONTACT_LABEL[log.result]}${log.note ? `：${log.note}` : ''}` : null
  }
  const personNote = (r: AttendanceRow) => data.notes.find((n) => n.internId === r.intern.id && n.date === today)?.text ?? r.record?.note

  return (
    <div className="page dashboard-page">
      <header className="briefing-header">
        <p>{formatShortDate(today)} · <time>{toTimeString(now)}</time> · <span lang="en">{dayLabel(days.filter((d) => d <= today).length, days.length)}</span></p>
        <LiveStatus />
      </header>
      <div aria-live="polite">{day.settled ? <Complete day={day} /> : <p className="sr-only">還有 {day.missing} 人未簽到</p>}</div>

      <section className="stats" aria-label="今日出勤統計">
        <div className="counters" role="group" aria-label="點選可篩選">
          {stat(null, 'wide-only')}{stat('present')}{stat('missing')}{stat('leave', 'wide-only')}{stat('absent', 'wide-only')}
        </div>
        <p className="progress-line"><span>簽到完成率</span><strong>{rate(day)}%</strong></p>
        <div className="progress" aria-hidden>
          {STATUSES.map((s) => day[s] > 0 && <i key={s} className={`status-${s}`} style={{ flexGrow: day[s] }} />)}
        </div>
      </section>
      <div className="counters-more" role="group" aria-label="其他統計，點選可篩選">
        {stat(null)}{stat('leave')}{stat('absent')}
      </div>

      <div className="dashboard">
        <section aria-labelledby="class-heading" className="board-section" ref={boardSection}>
          <h2 id="class-heading" className="sr-only">各班出勤</h2>
          <div className="filter-chips" role="group" aria-label="快速篩選">
            {FILTERS.map((f) => (
              <button key={f ?? 'all'} type="button" aria-pressed={filter === f} onClick={() => applyFilter(f)}>
                {f ? STATUS_LABEL[f] : '全部班級'}{f === 'missing' && day.missing > 0 && ` (${day.missing})`}
              </button>
            ))}
          </div>
          {layout.length === 0 && filter && (
            <div className="empty-line">
              <p>目前沒有「{STATUS_LABEL[filter]}」的實習生。</p>
              <button type="button" className="button secondary" onClick={() => applyFilter(null)}>返回全部班級</button>
            </div>
          )}
          <ul className="class-board" ref={board}>
            {layout.map(({ className, ids, open: defaultOpen }) => {
              const all = groups.find((g) => g.className === className)?.rows ?? []
              const state = classState(all)
              const key = `${today}-${filter}-${className}`
              const open = toggled[key] ?? defaultOpen
              return (
                <li key={className} data-class={className} className={`class-card class-${state}`}>
                  <h3>
                    <button type="button" aria-expanded={open} aria-controls={`class-${className}`} onClick={() => setToggled({ ...toggled, [key]: !open })}>
                      <strong>{className} 班</strong>
                      <span>
                        {state === 'incomplete' ? <CircleAlert size={18} aria-hidden /> : <CircleCheck size={18} aria-hidden />}
                        {state === 'incomplete' ? `尚缺 ${all.filter((r) => r.status === 'missing').length} 人` : state === 'all_present' ? '全員到齊' : '出勤確認完成'}
                      </span>
                      <ChevronDown className="chevron" size={20} aria-hidden />
                    </button>
                  </h3>
                  <ul className="people" id={`class-${className}`} hidden={!open}>
                    {ids.map((id) => byId.get(id)).filter((r) => r !== undefined).map((r) => {
                      const Icon = STATUS_ICON[r.status]
                      const note = r.status === 'missing' ? personNote(r) ?? contactText(r) : personNote(r)
                      return (
                        <li key={r.intern.id}>
                          <button type="button" className={`person status-${r.status}`} aria-haspopup="dialog" onClick={() => setSelected({ id: r.intern.id, view: 'main' })}>
                            <Icon size={20} aria-hidden />
                            <span className="person-main">
                              <strong>{r.intern.name}</strong>
                              {note && <small>{note}</small>}
                            </span>
                            <span className="person-status">
                              {r.status !== 'present' ? STATUS_LABEL[r.status] : (
                                <><span className="sr-only">已簽到 </span>{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '補登'}</>
                              )}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              )
            })}
          </ul>
          <p className="hint">點選姓名可聯繫、補登或登記請假。紀錄不能證明是本人操作。</p>
        </section>

        <div className="briefing-side">
          {missing.length > 0 && (
            <section className="todo-panel" aria-labelledby="todo-heading">
              <h2 id="todo-heading"><CircleAlert size={18} aria-hidden />待處理事項（{missing.length}）</h2>
              <ul>
                {missing.map((r) => (
                  <li key={r.intern.id}>
                    <div><strong>{r.intern.name}</strong><span>{r.intern.className} 班，未簽到</span><p>{contactText(r) ?? '尚未聯繫'}</p></div>
                    <button type="button" className="button contact" onClick={() => setSelected({ id: r.intern.id, view: 'contact' })} aria-label={`聯繫 ${r.intern.name}`}>
                      <MessageCircle size={17} aria-hidden />聯繫
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <CloseDayPanel key={today} date={today} rows={rows} day={day} />
        </div>
      </div>

      {selected && selectedRow && <PersonSheet key={selected.id} row={selectedRow} initialView={selected.view} onClose={() => setSelected(null)} />}
    </div>
  )
}
