import { Copy } from 'lucide-react'
import { useState } from 'react'
import { MAX_REASON, windowState, type AttendanceRow } from '../../domain/attendance'
import { dailySummary, type Briefing } from '../../domain/briefing'
import { toTimeString } from '../../domain/time'
import type { DateString } from '../../domain/types'
import { useCopy } from '../../services/clipboard'
import { useApp, useData, useNow } from '../../state/AppState'

export function CloseDayPanel({ date, rows, day }: { date: DateString; rows: AttendanceRow[]; day: Briefing }) {
  const { api, run } = useApp()
  const { settings, contactLogs, closures } = useData()
  const now = useNow()
  const copy = useCopy()
  const closure = closures.find((c) => c.date === date)
  const [note, setNote] = useState(closure?.note ?? '')
  const [acknowledged, setAcknowledged] = useState(false)

  const unresolved = day.issues.length
  const waiting = !day.settled && windowState(now, settings) !== 'closed'
  const blocked = waiting || (unresolved > 0 && (!acknowledged || !note.trim()))
  const summary = dailySummary({
    schoolName: settings.schoolName, date, rows, contactLogs, closure, isTest: true, note: closure ? closure.note ?? '' : note,
  })

  return (
    <section className="close-panel" aria-labelledby="close-heading">
      <h2 id="close-heading">每日結案</h2>
      {closure ? (
        <>
          <p className="closed-line">已於 {toTimeString(new Date(closure.closedAt))} 結案{closure.unresolved > 0 && `，${closure.unresolved} 人待後續處理`}。</p>
          {closure.note && <p>備註：{closure.note}</p>}
          <p className="hint">之後若修正今日出勤，會自動重新開啟，需再次結案。</p>
        </>
      ) : (
        <>
          <label className="field">
            <span>今日行政備註{unresolved > 0 && <em>仍有異常時必填</em>}</span>
            <textarea rows={2} maxLength={MAX_REASON} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {waiting ? (
            <p className="hint">全部確認完畢，或 {settings.closesAt} 停止簽到後即可結案。</p>
          ) : unresolved > 0 && (
            <label className="check">
              <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
              <span>我已知悉還有 {unresolved} 人的異常尚未處理</span>
            </label>
          )}
          <button type="button" className="button primary large" disabled={blocked} onClick={() => run(() => api.closeDay(note, acknowledged), '今日已結案')}>
            結案
          </button>
        </>
      )}
      <button type="button" className="button secondary large" onClick={() => copy(summary, '行政摘要')}><Copy size={16} aria-hidden />複製行政摘要</button>
      <details className="disclosure">
        <summary>預覽摘要內容</summary>
        <pre className="summary-text" tabIndex={0}>{summary}</pre>
      </details>
    </section>
  )
}
