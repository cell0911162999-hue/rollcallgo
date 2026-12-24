import { useState } from 'react'
import { StatusBadge } from '../../components/StatusBadge'
import { buildRows } from '../../domain/attendance'
import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import type { CorrectionRequest } from '../../domain/types'
import { useApp, useData, useNow } from '../../state/AppState'

function PendingRequest({ request }: { request: CorrectionRequest }) {
  const { repository, run } = useApp()
  const data = useData()
  const now = useNow()
  const [note, setNote] = useState('')
  const [error, setError] = useState(false)
  const intern = data.interns.find((i) => i.id === request.internId)
  const current = buildRows(data, request.date, request.date, now).find((r) => r.intern.id === request.internId)
  if (!intern) return null

  function review(approve: boolean) {
    if (!approve && !note.trim()) return setError(true)
    void run(
      () => repository.reviewCorrection(request.id, approve, note),
      approve ? `已核准${intern!.name}的申請` : `已退回${intern!.name}的申請`,
    )
  }

  return (
    <li className="request">
      <h3>{intern.name}<span>{intern.className} 班，{formatShortDate(request.date)}</span></h3>
      <p className="request-change">
        {current && <StatusBadge status={current.status} />}
        {current?.record?.checkInAt && <span>{toTimeString(new Date(current.record.checkInAt))} 簽到，</span>}
        <span>申請更正為</span>
        <StatusBadge status={request.requestedStatus} />
      </p>
      <blockquote>{request.reason}</blockquote>
      <label className="field">
        <span>審核說明<em>退回時必填</em></span>
        <input type="text" maxLength={200} value={note} aria-invalid={error} onChange={(e) => { setNote(e.target.value); setError(false) }} />
      </label>
      {error && <p className="error-box" role="alert">退回時請填寫原因，讓實習生知道如何處理。</p>}
      <div className="request-actions">
        <button type="button" className="button secondary" onClick={() => review(false)}>退回</button>
        <button type="button" className="button primary" onClick={() => review(true)}>核准並更正</button>
      </div>
    </li>
  )
}

export function ReviewPage() {
  const data = useData()
  const pending = data.corrections.filter((c) => c.state === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return (
    <div className="page">
      <header className="page-header"><div><h1>審核</h1><p aria-live="polite">{pending.length} 件更正申請待審</p></div></header>
      <div className="review">
        <section aria-labelledby="pending-heading">
          <h2 id="pending-heading">更正申請</h2>
          {pending.length === 0
            ? <p className="empty-line">目前沒有待審的申請。實習生送出後會顯示在這裡。</p>
            : <ul className="request-list">{pending.map((r) => <PendingRequest key={r.id} request={r} />)}</ul>}
        </section>
        <section aria-labelledby="audit-heading">
          <h2 id="audit-heading">異動紀錄</h2>
          {data.audit.length === 0 ? <p className="empty-line">還沒有異動。簽到、調整、審核、名冊與設定的變更會列在這裡。</p> : (
            <ol className="audit-list">
              {data.audit.map((a) => (
                <li key={a.id}>
                  <time dateTime={a.at}>{formatShortDate(toDateString(new Date(a.at)))} {toTimeString(new Date(a.at))}</time>
                  <strong>{a.summary}</strong>
                  <span>{a.actor}{a.reason && `，原因：${a.reason}`}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="hint">模擬紀錄，重新整理後清除。正式版寫入資料庫後不可修改或刪除。</p>
        </section>
      </div>
    </div>
  )
}
