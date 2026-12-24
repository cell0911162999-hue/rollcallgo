import { ChevronDown, CircleAlert, CircleCheck, FlaskConical, MessageCircle, RefreshCw, Users, Wifi, WifiOff } from 'lucide-react'
import { useRef, useState } from 'react'
import { ClassPlaque } from '../../components/ClassPlaque'
import { STATUS_ICON } from '../../components/StatusBadge'
import { buildRows, classState, countStatus, groupByClass, STATUS_LABEL, STATUSES, type AttendanceRow } from '../../domain/attendance'
import { briefing, CONTACT_LABEL, type Briefing } from '../../domain/briefing'
import { formatLongDate, formatShortDate, toDateString, toTimeString, toTimeWithSeconds } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useApp, useData, useNow } from '../../state/AppState'
import { CloseDayPanel } from './CloseDayPanel'
import { PersonSheet } from './PersonSheet'
import { useBoardLayout } from './useBoardLayout'

type Filter = AttendanceStatus | null

const FILTERS: Filter[] = [null, 'missing', 'present', 'leave', 'absent']

const rate = (day: Briefing) => Math.round((day.present / day.expected) * 100)

function LiveStatus() {
  const { live } = useApp()
  return (
    <div className={live.connected ? 'live' : 'live live-off'} role="status">
      {live.connected ? <Wifi size={16} aria-hidden /> : <WifiOff size={16} aria-hidden />}
      <span>
        {live.connected ? '模擬即時同步中' : '連線中斷，畫面可能不是最新'}
        {live.updatedAt && <span className="live-time" aria-live="off">，最後更新 {toTimeWithSeconds(live.updatedAt)}</span>}
      </span>
      {!live.connected && (
        <button type="button" className="button secondary" onClick={() => void live.reconnect()}><RefreshCw size={16} aria-hidden />重新連線</button>
      )}
    </div>
  )
}

function Headline({ day }: { day: Briefing }) {
  if (day.missing) return <h1>還有 <span className="headline-missing">{day.missing} 人</span>未簽到</h1>
  const all = day.present === day.expected
  return (
    <div className="complete">
      <CircleCheck size={34} aria-hidden />
      <div>
        <p lang="en">{all ? 'All Present!' : 'Attendance Complete!'}</p>
        <h1>{all ? '今日全到！' : '今日出勤確認完成。'}</h1>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const data = useData()
  const now = useNow()
  const { server, notify } = useApp()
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
        <header className="page-header"><div><p className="date-line">{formatLongDate(today)}</p><h1>今天沒有需要點名的實習生</h1></div></header>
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

  const contactText = (r: AttendanceRow) => {
    const log = data.contactLogs.findLast((l) => l.internId === r.intern.id && l.date === today)
    return log ? `${toTimeString(new Date(log.at))} ${CONTACT_LABEL[log.result]}${log.note ? `：${log.note}` : ''}` : '尚未聯繫'
  }
  const personNote = (r: AttendanceRow) => data.notes.find((n) => n.internId === r.intern.id && n.date === today)?.text ?? r.record?.note

  return (
    <div className="page dashboard-page">
      <header className="briefing-header">
        <p className="date-line"><span className="briefing-label" lang="en">Morning Briefing</span>　{formatShortDate(today)}　<time>{toTimeString(now)}</time></p>
        <div aria-live="polite"><Headline day={day} /></div>
        <LiveStatus />
      </header>

      <section className="stats" aria-label="今日出勤統計">
        <div className="counters" role="group" aria-label="點選可篩選">
          <button type="button" aria-pressed={!filter} onClick={() => applyFilter(null)}>
            <strong>{day.expected}</strong><span><Users size={14} aria-hidden />應到</span>
          </button>
          {STATUSES.map((s) => {
            const done = s === 'missing' && day.missing === 0
            const Icon = done ? CircleCheck : STATUS_ICON[s]
            return (
              <button key={s} type="button" className={`status-${done ? 'present is-done' : s}${s === 'missing' ? ' key' : ''}`} aria-pressed={filter === s} onClick={() => applyFilter(filter === s ? null : s)}>
                <strong>{day[s]}</strong><span><Icon size={14} aria-hidden />{STATUS_LABEL[s]}</span>
              </button>
            )
          })}
        </div>
        <div className="progress-line">
          <div className="progress" aria-hidden>
            {STATUSES.map((s) => day[s] > 0 && <i key={s} className={`status-${s}`} style={{ flexGrow: day[s] }} />)}
          </div>
          <span>簽到完成率 {rate(day)}%</span>
        </div>
      </section>

      <div className="dashboard">
        <section aria-labelledby="class-heading" className="board-section" ref={boardSection}>
          <h2 id="class-heading">各班出勤</h2>
          <div className="filter-chips" role="group" aria-label="快速篩選">
            {FILTERS.map((f) => {
              const Icon = f ? STATUS_ICON[f] : Users
              return (
                <button key={f ?? 'all'} type="button" className={f ? `status-${f}` : ''} aria-pressed={filter === f} onClick={() => applyFilter(f)}>
                  <Icon size={16} aria-hidden />{f ? STATUS_LABEL[f] : '全部班級'}
                </button>
              )
            })}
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
              const absentees = countStatus(all, 'missing')
              const key = `${today}-${filter}-${className}`
              const open = toggled[key] ?? defaultOpen
              return (
                <li key={className} data-class={className} className={`class-card class-${state}`}>
                  <h3>
                    <button type="button" aria-expanded={open} aria-controls={`class-${className}`} onClick={() => setToggled({ ...toggled, [key]: !open })}>
                      <ClassPlaque name={className} />
                      <span className="class-state">
                        <strong>
                          {state === 'incomplete' ? <CircleAlert size={18} aria-hidden /> : <CircleCheck size={18} aria-hidden />}
                          {state === 'incomplete' ? `尚缺 ${absentees} 人` : state === 'all_present' ? '全員到齊' : '出勤確認完成'}
                        </strong>
                        <small>已簽到 {countStatus(all, 'present')}/{all.length}</small>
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
                              {STATUS_LABEL[r.status]}
                              {r.status === 'present' && <small>{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '補登'}</small>}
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
          <p className="hint">點選姓名可聯繫、補登或登記請假。實習生免登入簽到，紀錄不能證明是本人操作。</p>
        </section>

        <div className="briefing-side">
          {missing.length > 0 && (
            <section className="todo-panel" aria-labelledby="todo-heading">
              <h2 id="todo-heading"><CircleAlert size={18} aria-hidden />待處理事項（{missing.length}）</h2>
              <ul>
                {missing.map((r) => (
                  <li key={r.intern.id}>
                    <div><strong>{r.intern.name}</strong><span>{r.intern.className} 班，未簽到</span><p>{contactText(r)}</p></div>
                    <button type="button" className="button contact" onClick={() => setSelected({ id: r.intern.id, view: 'contact' })} aria-label={`聯繫 ${r.intern.name}`}>
                      <MessageCircle size={17} aria-hidden />聯繫
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <CloseDayPanel key={today} date={today} rows={rows} day={day} />
          <details className="disclosure demo">
            <summary><FlaskConical size={16} aria-hidden /> 原型工具：即時更新</summary>
            <div>
              <button
                type="button" className="button secondary"
                onClick={async () => { const name = await server.demo.remoteCheckIn(); notify(name ? `模擬：${name}剛完成簽到` : '目前不在簽到時段，或已無人可簽到') }}
              >模擬一位實習生簽到</button>
              <button type="button" className="button secondary" onClick={() => server.demo.dropRealtime()}>模擬連線中斷</button>
              <p className="hint">只在這個分頁內模擬，沒有與其他手機同步。</p>
            </div>
          </details>
        </div>
      </div>

      {selected && selectedRow && <PersonSheet key={selected.id} row={selectedRow} initialView={selected.view} onClose={() => setSelected(null)} />}
    </div>
  )
}
