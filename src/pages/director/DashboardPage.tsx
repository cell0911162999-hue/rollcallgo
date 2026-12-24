import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react'
import { useRef, useState } from 'react'
import { PersonRow } from '../../components/PersonRow'
import { STATUS_ICON } from '../../components/StatusBadge'
import { buildRows, groupByClass, STATUS_LABEL } from '../../domain/attendance'
import { briefing } from '../../domain/briefing'
import { toDateString, toTimeString } from '../../domain/time'
import type { AttendanceStatus } from '../../domain/types'
import { useApp, useData, useNow } from '../../state/AppState'
import { CloseDayDialog } from './CloseDayDialog'
import { PersonSheet } from './PersonSheet'
import { PulseSection } from './PulseSection'
import { useBoardLayout } from './useBoardLayout'

/** 連線正常時只佔一行小字，中斷時才展開說明 */
function LiveStatus() {
  const { live, server } = useApp()
  if (live.connected === null) return <p className="live" role="status">連線中</p>
  if (live.connected) return <p className="live" role="status"><i aria-hidden />{server.demo ? '模擬同步中' : '即時同步中'}</p>
  return (
    <div className="live-off" role="status">
      <p><strong>連線中斷</strong>{live.updatedAt && ` · 最後更新 ${toTimeString(live.updatedAt)}`}</p>
      <button type="button" className="button" onClick={() => void live.reconnect()}>重新連線</button>
    </div>
  )
}

export function DashboardPage() {
  const data = useData()
  const now = useNow()
  const [filter, setFilter] = useState<AttendanceStatus | null>(null)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [closing, setClosing] = useState(false)
  const board = useRef<HTMLUListElement>(null)

  const today = toDateString(now)
  const rows = buildRows(data, today, today, now)
  const day = briefing(rows)
  const byId = new Map(rows.map((r) => [r.intern.id, r]))
  const groups = groupByClass(rows)
  const layout = useBoardLayout({
    groups, board, filtered: filter !== null, hold: selected !== null || closing,
    viewKey: `${today}|${filter}|${rows.map((r) => r.intern.id + r.intern.className).join()}`,
    matches: (r) => !filter || r.status === filter,
  })
  const selectedRow = selected && byId.get(selected)
  const closure = data.closures.find((c) => c.date === today)

  if (!rows.length) return <div className="page"><p className="empty-line">今天沒有需要點名的實習生</p></div>

  /** 點數字只看該狀態，再點一次恢復 */
  const stat = (s: AttendanceStatus) => {
    const done = s === 'missing' && day.missing === 0
    const Icon = done ? CircleCheck : STATUS_ICON[s]
    return (
      <button type="button" className={done ? 'status-present is-done' : `status-${s}`} aria-pressed={filter === s} onClick={() => setFilter(filter === s ? null : s)}>
        <strong>{day[s]}</strong><span><Icon size={16} aria-hidden />{STATUS_LABEL[s]}</span>
      </button>
    )
  }

  return (
    <div className="page dashboard">
      <div className="overview">
        <LiveStatus />
        <section className="stats" aria-label="今日出勤統計">
          <div className="counters">{stat('present')}{stat('missing')}</div>
          <div className="progress" aria-hidden><i style={{ width: `${(day.present / day.expected) * 100}%` }} /></div>
        </section>
        <p className="totals"><span>應到 {day.expected}</span><span>完成率 {Math.round((day.present / day.expected) * 100)}%</span></p>
        {(day.leave > 0 || day.absent > 0) && (
          <div className="exceptions">{day.leave > 0 && stat('leave')}{day.absent > 0 && stat('absent')}</div>
        )}
        <p className={day.settled ? 'all-done' : 'sr-only'} aria-live="polite">
          {!day.settled ? `還有 ${day.missing} 人未簽到` : day.present === day.expected ? '今日全到！' : '今日出勤確認完成'}
        </p>
      </div>

      <section aria-label="各班出勤">
        {filter && (
          <p className="filtering">
            <span>只看{STATUS_LABEL[filter]}{layout.length === 0 && '：目前沒有人'}</span>
            <button type="button" className="text-button" onClick={() => setFilter(null)}>顯示全部</button>
          </p>
        )}
        <ul className="class-board" ref={board}>
          {layout.map(({ className, ids, open: defaultOpen }) => {
            const missing = groups.find((g) => g.className === className)?.missing ?? 0
            const key = `${today}-${filter}-${className}`
            const open = toggled[key] ?? defaultOpen
            const Icon = missing ? CircleAlert : CircleCheck
            return (
              <li key={className} data-class={className}>
                <h2 className={missing ? 'status-missing' : 'status-present'}>
                  <button type="button" aria-expanded={open} aria-controls={`class-${className}`} onClick={() => setToggled({ ...toggled, [key]: !open })}>
                    <strong>{className} 班</strong>
                    <span><Icon size={16} aria-hidden />{missing ? `${missing} 人未簽到` : '已確認'}</span>
                    <ChevronDown className="chevron" size={18} aria-hidden />
                  </button>
                </h2>
                <ul className="people" id={`class-${className}`} hidden={!open}>
                  {ids.map((id) => byId.get(id)).filter((r) => r !== undefined).map((r) => (
                    <li key={r.intern.id}><PersonRow row={r} onSelect={() => setSelected(r.intern.id)} /></li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
        <PulseSection today={today} />
        <button type="button" className="text-button close-day" aria-haspopup="dialog" onClick={() => setClosing(true)}>
          {closure ? `已於 ${toTimeString(new Date(closure.closedAt))} 結案` : '今日結案'}
        </button>
      </section>

      {closing && <CloseDayDialog date={today} rows={rows} day={day} onClose={() => setClosing(false)} />}
      {selected && selectedRow && <PersonSheet key={selected} row={selectedRow} onClose={() => setSelected(null)} />}
    </div>
  )
}
