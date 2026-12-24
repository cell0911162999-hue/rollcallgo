import { FileUp, Pencil, Search, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { maskPhone } from '../../domain/roster'
import type { Intern } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'
import { ImportDialog } from './ImportDialog'
import { InternDialog } from './InternDialog'

export function RosterPage() {
  const { api, run } = useApp()
  const { interns } = useData()
  const [query, setQuery] = useState('')
  const [className, setClassName] = useState('')
  const [dialog, setDialog] = useState<'import' | 'create' | Intern | null>(null)

  const classes = [...new Set(interns.map((i) => i.className))].sort()
  const q = query.trim().toLowerCase()
  const list = interns
    .filter((i) => (!className || i.className === className) && (!q || `${i.name}${i.code}${i.university}`.toLowerCase().includes(q)))
    .sort((a, b) => a.className.localeCompare(b.className) || a.code.localeCompare(b.code))
  const active = interns.filter((i) => !i.inactiveSince).length

  return (
    <div className="page">
      <header className="page-header">
        <div><h1>實習生名冊</h1><p>點名中 {active} 人，共 {classes.length} 班</p></div>
        <div className="header-actions">
          <button type="button" className="button secondary" onClick={() => setDialog('import')}><FileUp size={18} aria-hidden />匯入 Excel</button>
          <button type="button" className="button primary" onClick={() => setDialog('create')}><UserPlus size={18} aria-hidden />新增實習生</button>
        </div>
      </header>
      <div className="filters">
        <label className="field grow">
          <span>搜尋</span>
          <span className="input-icon"><Search size={18} aria-hidden /><input type="search" value={query} placeholder="姓名、編號或學校" onChange={(e) => setQuery(e.target.value)} /></span>
        </label>
        <label className="field">
          <span>實習班級</span>
          <select value={className} onChange={(e) => setClassName(e.target.value)}>
            <option value="">全部班級</option>
            {classes.map((c) => <option key={c} value={c}>{c} 班</option>)}
          </select>
        </label>
      </div>
      {list.length === 0 ? <p className="empty-line">沒有符合條件的實習生。請調整搜尋條件，或匯入名冊。</p> : (
        <table className="data-table stack">
          <thead><tr><th>班級</th><th>姓名</th><th>實習編號</th><th>就讀學校</th><th>手機</th><th>簽到頁</th><th>點名</th><th><span className="sr-only">操作</span></th></tr></thead>
          <tbody>
            {list.map((i) => (
              <tr key={i.id} className={i.inactiveSince ? 'row-inactive' : undefined}>
                <td data-label="班級"><strong>{i.className}</strong></td>
                <td data-label="姓名">{i.name}</td>
                <td data-label="實習編號">{i.code}</td>
                <td data-label="就讀學校">{i.university || '未提供'}</td>
                <td data-label="手機">{maskPhone(i.phone)}</td>
                <td data-label="簽到頁">{i.publicConsent ? '同意公開' : '不公開'}</td>
                <td data-label="點名">
                  <label className="switch">
                    <input
                      type="checkbox" role="switch" checked={!i.inactiveSince} aria-label={`將${i.name}列入點名`}
                      onChange={(e) => void run(
                        () => api.setInternActive(i.id, e.target.checked),
                        e.target.checked ? `已將${i.name}列入點名` : `已停止${i.name}的點名，過去紀錄保留`,
                      )}
                    />
                    <span>{i.inactiveSince ? '已停止' : '列入'}</span>
                  </label>
                </td>
                <td className="cell-action">
                  <button type="button" className="button secondary" onClick={() => setDialog(i)} aria-label={`編輯 ${i.name}`}><Pencil size={16} aria-hidden />編輯</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">以上皆為虛構人員。手機僅顯示部分號碼，完整資料在編輯與聯繫視窗中查看。</p>
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} />}
      {dialog === 'create' && <InternDialog onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && <InternDialog intern={dialog} onClose={() => setDialog(null)} />}
    </div>
  )
}
