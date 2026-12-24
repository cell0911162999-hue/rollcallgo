import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import type { AttendanceRow } from '../../domain/attendance'
import { dailySummary, type Briefing } from '../../domain/briefing'
import { toTimeString } from '../../domain/time'
import type { DateString } from '../../domain/types'
import { useCopy } from '../../services/clipboard'
import { useApp, useData } from '../../state/AppState'

export function CloseDayDialog({ date, rows, day, onClose }: { date: DateString; rows: AttendanceRow[]; day: Briefing; onClose(): void }) {
  const { api, run } = useApp()
  const { settings, closures, environment } = useData()
  const copy = useCopy()
  const closure = closures.find((c) => c.date === date)
  const [acknowledged, setAcknowledged] = useState(false)
  const summary = dailySummary({ schoolName: settings.schoolName, date, rows, closure, isTest: environment === 'test' })

  return (
    <Dialog title="今日結案" onClose={onClose} dismissable>
      <div className="dialog-body">
        {closure ? (
          <p>已於 {toTimeString(new Date(closure.closedAt))} 結案{closure.unresolved > 0 && `，${closure.unresolved} 人未簽到`}。</p>
        ) : day.missing > 0 && (
          <label className="check">
            <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
            <span>我已知悉還有 {day.missing} 人未簽到</span>
          </label>
        )}
        <p className="hint">結案後若出勤有變動，會自動重新開啟。</p>
        <details className="disclosure">
          <summary>行政摘要</summary>
          <pre className="summary-text" tabIndex={0}>{summary}</pre>
        </details>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={() => copy(summary, '行政摘要')}>複製摘要</button>
        {!closure && (
          <button
            type="button" className="button primary" disabled={day.missing > 0 && !acknowledged}
            onClick={async () => { if (await run(() => api.closeDay(acknowledged), '今日已結案')) onClose() }}
          >結案</button>
        )}
      </footer>
    </Dialog>
  )
}
