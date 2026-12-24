import { AuditList } from '../../components/AuditList'
import { useData } from '../../state/AppState'

export function AuditPage() {
  const { audit, interns } = useData()
  const names = new Map(interns.map((i) => [i.id, i.name]))
  return (
    <div className="page">
      {audit.length === 0 ? <p className="empty-line">還沒有異動</p>
        : <AuditList entries={audit} nameOf={(id) => names.get(id) ?? '已刪除的實習生'} />}
    </div>
  )
}
