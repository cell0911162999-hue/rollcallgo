import { useState } from 'react'
import type { Intern } from '../../domain/types'
import { useData } from '../../state/AppState'
import { ImportDialog } from './ImportDialog'
import { InternDialog } from './InternDialog'

export function RosterPage() {
  const { interns, retention } = useData()
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<'import' | 'create' | Intern | null>(null)

  const q = query.trim()
  const list = interns.filter((i) => `${i.className} ${i.name}`.includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'))
  const classes = [...new Set(list.map((i) => i.className))].sort()

  return (
    <div className="page">
      {retention.archivedAt ? <p className="hint">資料已封存，僅供查閱。</p> : (
        <div className="page-actions">
          <button type="button" className="button primary" onClick={() => setDialog('import')}>匯入 Excel</button>
          <button type="button" className="button secondary" onClick={() => setDialog('create')}>新增</button>
        </div>
      )}
      <label className="search"><span className="sr-only">搜尋姓名或班級</span><input type="search" value={query} placeholder="搜尋姓名或班級" onChange={(e) => setQuery(e.target.value)} /></label>
      {list.length === 0 && <p className="empty-line">{interns.length ? '沒有符合的實習生' : '名冊是空的'}</p>}
      {classes.map((c) => (
        <section key={c} className="list-group">
          <h2>{c} 班</h2>
          <ul>
            {list.filter((i) => i.className === c).map((i) => (
              <li key={i.id}>
                <button type="button" className="person" aria-haspopup="dialog" disabled={!!retention.archivedAt} onClick={() => setDialog(i)}>
                  <span className="person-name">{i.name}</span>{i.inactiveSince && <span className="person-status">已停用</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
      {dialog === 'create' && <InternDialog onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <InternDialog intern={dialog} onClose={() => setDialog(null)} />}
    </div>
  )
}
