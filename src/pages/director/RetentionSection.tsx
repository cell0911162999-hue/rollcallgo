import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Dialog } from '../../components/Dialog'
import { hasEnded, internshipDays } from '../../domain/attendance'
import { formatShortDate, toDateString } from '../../domain/time'
import { DELETE_PHRASE } from '../../services/api'
import { useApp, useData, useNow } from '../../state/AppState'

/** 資料保存管理。系統不會自動刪除，保存期限由主任決定 */
export function RetentionSection() {
  const { api, run } = useApp()
  const { settings, retention, interns, records } = useData()
  const [dialog, setDialog] = useState<'archive' | 'delete' | null>(null)
  const ended = hasEnded(toDateString(useNow()), internshipDays(settings))
  const archived = retention.archivedAt

  return (
    <section aria-labelledby="retention-title">
      <h2 id="retention-title" className="section-title">資料保存</h2>
      <label className="switch">
        <span>簽到頁姓名選單
          <small>{archived ? '已封存，停止提供' : ended ? '實習已結束，自動停止提供' : retention.rosterPublic ? '任何人開啟簽到頁都能看到班級與姓名' : '已停用，無法自助簽到'}</small>
        </span>
        <input
          type="checkbox" role="switch" checked={retention.rosterPublic && !ended} disabled={ended || !!archived}
          onChange={(e) => void run(() => api.setRosterPublic(e.target.checked), e.target.checked ? '已開放姓名選單' : '已停用姓名選單')}
        />
      </label>
      <label className="switch">
        <span>實習花園
          <small>{retention.gardenEnabled ? '簽到成功後可以選一朵花種下，選填，不影響出勤' : '已關閉，簽到後不會出現花園'}</small>
        </span>
        <input
          type="checkbox" role="switch" checked={retention.gardenEnabled} disabled={!!archived}
          onChange={(e) => void run(() => api.setGardenEnabled(e.target.checked), e.target.checked ? '已開啟花園' : '已關閉花園，種下的花會保留')}
        />
      </label>
      {!ended && !archived ? <p className="hint">實習結束後，可在這裡封存與刪除資料。</p> : (
        <div className="retention-actions">
          <Link className="button secondary" to="/director/records/reports">匯出報表</Link>
          {archived ? (
            <>
              <button type="button" className="button secondary" onClick={() => void run(() => api.setArchived(false), '已解除封存')}>解除封存</button>
              <button type="button" className="button danger" onClick={() => setDialog('delete')}>刪除資料</button>
            </>
          ) : <button type="button" className="button secondary" onClick={() => setDialog('archive')}>封存</button>}
        </div>
      )}
      {archived && <p className="hint">{formatShortDate(toDateString(new Date(archived)))} 封存，資料僅供查閱。</p>}

      {dialog === 'archive' && (
        <Dialog title="封存實習資料" onClose={() => setDialog(null)} dismissable>
          <div className="dialog-body"><p>封存後，出勤、名冊與設定不能修改，簽到頁不再提供姓名。之後可以解除封存。</p></div>
          <footer className="dialog-footer">
            <button type="button" className="button" onClick={() => setDialog(null)}>取消</button>
            <button type="button" className="button primary" onClick={async () => { if (await run(() => api.setArchived(true), '已封存')) setDialog(null) }}>確認封存</button>
          </footer>
        </Dialog>
      )}
      {dialog === 'delete' && <DeleteDialog people={interns.length} records={records.length} onClose={() => setDialog(null)} />}
    </section>
  )
}

function DeleteDialog({ people, records, onClose }: { people: number; records: number; onClose(): void }) {
  const { api, run } = useApp()
  const [backup, setBackup] = useState(false)
  const [text, setText] = useState('')
  return (
    <Dialog title="刪除實習資料" onClose={onClose}>
      <div className="dialog-body">
        <p>將刪除 {people} 位實習生與 {records} 筆出勤紀錄，<strong>無法復原</strong>。異動紀錄會保留，但不含姓名。</p>
        <p>刪除前請先<Link to="/director/records/reports">匯出完整報表</Link>並妥善保存。</p>
        <label className="check">
          <input type="checkbox" checked={backup} onChange={(e) => setBackup(e.target.checked)} />
          <span>我已匯出並保存報表</span>
        </label>
        <label className="field">
          <span>輸入「{DELETE_PHRASE}」</span>
          <input value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>取消</button>
        <button
          type="button" className="button danger" disabled={!backup || text.trim() !== DELETE_PHRASE}
          onClick={async () => { if (await run(() => api.deleteInternshipData(backup, text.trim()), '實習資料已刪除')) onClose() }}
        >永久刪除</button>
      </footer>
    </Dialog>
  )
}
