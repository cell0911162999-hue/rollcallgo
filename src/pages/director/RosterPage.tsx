import { useState } from 'react'
import { ClassLines } from '../../components/ClassLines'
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

  return (
    <div className="page">
      {retention.archivedAt && <p className="hint">資料已封存，僅供查閱。</p>}
      <div className="roster-bar">
        <label className="search"><span className="sr-only">搜尋姓名或班級</span><input type="search" value={query} placeholder="搜尋" onChange={(e) => setQuery(e.target.value)} /></label>
        {!retention.archivedAt && (
          <>
            <button type="button" className="button secondary" onClick={() => setDialog('create')}>新增</button>
            <button type="button" className="button primary" aria-label="匯入 Excel" onClick={() => setDialog('import')}>匯入</button>
          </>
        )}
      </div>
      {list.length === 0 && <p className="empty-line">{interns.length ? '沒有符合的實習生' : '名冊是空的'}</p>}
      <ClassLines items={list} classOf={(i) => i.className} keyOf={(i) => i.id}>
        {(i) => (
          <button type="button" className="person" aria-haspopup="dialog" disabled={!!retention.archivedAt} onClick={() => setDialog(i)}>
            <span className="person-name">{i.name}</span>{i.inactiveSince && <span className="person-status">已停用</span>}
          </button>
        )}
      </ClassLines>
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
      {dialog === 'create' && <InternDialog onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <InternDialog intern={dialog} onClose={() => setDialog(null)} />}
    </div>
  )
}
