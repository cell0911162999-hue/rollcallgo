import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import { useData } from '../../state/AppState'

export function AuditPage() {
  const { audit } = useData()
  return (
    <div className="page">
      <header className="page-header"><div><h1>異動紀錄</h1><p>簽到、補登、名冊與設定的變更</p></div></header>
      {audit.length === 0 ? <p className="empty-line">還沒有異動。簽到、補登、名冊與設定的變更會列在這裡。</p> : (
        <ol className="audit-list">
          {audit.map((a) => (
            <li key={a.id}>
              <time dateTime={a.at}>{formatShortDate(toDateString(new Date(a.at)))} {toTimeString(new Date(a.at))}</time>
              <strong>{a.summary}</strong>
              <span>{a.actor}{a.reason && `，原因：${a.reason}`}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="hint">模擬紀錄，重新整理後清除。正式版寫入資料庫後不可修改或刪除。</p>
    </div>
  )
}
