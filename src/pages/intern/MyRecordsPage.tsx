import { useState } from 'react'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows, countStatus, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import type { CorrectionRequest } from '../../domain/types'
import { useData, useNow } from '../../state/AppState'

import { CorrectionDialog } from './CorrectionDialog'

const STATE_LABEL: Record<CorrectionRequest['state'], string> = { pending: '待審核', approved: '已核准', rejected: '已退回' }

export function MyRecordsPage() {
  const [requesting, setRequesting] = useState<AttendanceRow | null>(null)
  const data = useData()
  const now = useNow()
  const today = toDateString(now)
  const from = data.settings.makeupDays.reduce((a, b) => (b < a ? b : a), data.settings.startDate)
  const rows = buildRows(data, from, today, now).reverse()
  return (
    <div className="page narrow">
      <header className="page-header"><h1>我的紀錄</h1></header>
      <dl className="tally">
        {(['present', 'late', 'missing', 'leave', 'gps_issue'] as const).map((s) => (
          <div key={s}><dt>{STATUS_LABEL[s]}</dt><dd>{countStatus(rows, s)}<small>日</small></dd></div>
        ))}
      </dl>
      {rows.length === 0 ? <p className="empty-line">還沒有出勤紀錄。實習開始後會顯示在這裡。</p> : (
        <ul className="record-list">
          {rows.map((r) => {
            const request = data.corrections.findLast((c) => c.date === r.date)
            return (
            <li key={r.date}>
              <span className="record-date">{formatShortDate(r.date)}</span>
              <span className="record-time">{r.record?.checkInAt ? toTimeString(new Date(r.record.checkInAt)) : '--:--'}</span>
              <StatusBadge status={r.status} />
              {r.record?.note && <span className="record-note">{r.record.note}</span>}
              {request && (
                <span className="record-note">
                  申請更正為{STATUS_LABEL[request.requestedStatus]}：<strong>{STATE_LABEL[request.state]}</strong>
                  {request.reviewNote && `，${request.reviewNote}`}
                </span>
              )}
              {request?.state !== 'pending' && (
                <button type="button" className="text-button" onClick={() => setRequesting(r)} aria-label={`申請更正 ${formatShortDate(r.date)}`}>申請更正</button>
              )}
            </li>
            )
          })}
        </ul>
      )}
      {requesting && <CorrectionDialog row={requesting} onClose={() => setRequesting(null)} />}
    </div>
  )
}
