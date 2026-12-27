import { useState } from 'react'
import { AuditList } from '../../components/AuditList'
import { useData } from '../../state/AppState'

/** 先顯示最近幾筆，需要時再展開 */
const RECENT = 6

export function AuditPage() {
  const { audit, interns } = useData()
  const [all, setAll] = useState(false)
  const names = new Map(interns.map((i) => [i.id, i.name]))
  return (
    <div className="page">
      {audit.length === 0 ? <p className="empty-line">還沒有異動</p>
        : <AuditList entries={all ? audit : audit.slice(0, RECENT)} nameOf={(id) => names.get(id) ?? '已刪除的實習生'} />}
      {!all && audit.length > RECENT && <button type="button" className="button large" onClick={() => setAll(true)}>顯示全部 {audit.length} 筆</button>}
    </div>
  )
}
