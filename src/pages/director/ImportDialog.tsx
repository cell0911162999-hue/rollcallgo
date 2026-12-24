import { Download, FileSpreadsheet, FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { SAMPLE_IMPORT } from '../../data/mock'
import { formatPhone, parseRoster, type ImportAction, type ImportRow } from '../../domain/roster'
import { downloadRosterTemplate, readRosterFile } from '../../services/excel'
import { useApp, useData } from '../../state/AppState'

const ACTION_LABEL: Record<ImportAction, string> = { create: '新增', update: '更新', error: '有誤' }

export function ImportDialog({ onClose }: { onClose(): void }) {
  const { api, run } = useApp()
  const { interns } = useData()
  const [preview, setPreview] = useState<{ source: string; rows: ImportRow[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function show(source: string, sheet: unknown[][]) {
    const { rows, fatal } = parseRoster(sheet, interns)
    setError(fatal ?? null)
    setPreview(fatal ? null : { source, rows })
  }

  async function choose(file: File | undefined) {
    if (!file) return
    setBusy(true)
    try {
      show(file.name, await readRosterFile(file))
    } catch (e) {
      setPreview(null)
      setError(e instanceof Error ? e.message : '無法讀取檔案')
    }
    setBusy(false)
  }

  const valid = preview?.rows.filter((r) => r.action !== 'error') ?? []
  const count = (a: ImportAction) => preview?.rows.filter((r) => r.action === a).length ?? 0

  return (
    <Dialog title="匯入 Excel 名冊" onClose={onClose} wide>
      <div className="dialog-body">
        <p>檔案只在這個瀏覽器分頁中讀取，不會上傳。原型階段請勿選擇含真實個資的名冊。</p>
        <p className="hint">必要欄位為實習編號、姓名及實習班級。「同意公開」填「是」的人才會出現在簽到頁。</p>
        <div className="import-actions">
          <label className={busy ? 'button primary file-button disabled' : 'button primary file-button'}>
            <FileSpreadsheet size={18} aria-hidden />{busy ? '讀取中' : preview ? '改選其他檔案' : '選擇 .xlsx 檔'}
            <input
              type="file" accept=".xlsx" disabled={busy}
              onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }}
            />
          </label>
          <button type="button" className="button secondary" onClick={() => show('虛構示範名冊', SAMPLE_IMPORT)}>
            <FlaskConical size={18} aria-hidden />載入示範名冊
          </button>
          <button type="button" className="button secondary" onClick={() => void run(downloadRosterTemplate, '已下載範本')}>
            <Download size={18} aria-hidden />下載範本
          </button>
        </div>
        {error && <p className="error-box" role="alert">{error}</p>}
        {preview && (
          <>
            <p aria-live="polite" className="import-summary">
              <strong>{preview.source}</strong>：新增 {count('create')} 筆、更新 {count('update')} 筆、有誤 {count('error')} 筆
            </p>
            <div className="table-wrap" tabIndex={0} role="region" aria-label="匯入預覽">
              <table className="data-table">
                <thead><tr><th>列</th><th>處理</th><th>實習編號</th><th>姓名</th><th>班級</th><th>手機</th><th>Email</th><th>同意公開</th></tr></thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.line} className={r.action === 'error' ? 'row-error' : undefined}>
                      <td>{r.line}</td>
                      <td>
                        <span className={`import-tag import-${r.action}`}>{ACTION_LABEL[r.action]}</span>
                        {r.errors.length > 0 && <div className="cell-error">{r.errors.join('；')}</div>}
                      </td>
                      <td>{r.draft.code}</td><td>{r.draft.name}</td><td>{r.draft.className}</td>
                      <td>{formatPhone(r.draft.phone)}</td><td>{r.draft.email || '未提供'}</td>
                      <td>{r.draft.publicConsent === undefined ? '未填' : r.draft.publicConsent ? '是' : '否'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {count('error') > 0 && <p className="hint">有誤的列不會匯入。修正檔案後可再次匯入，編號相同者會更新。</p>}
          </>
        )}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>取消</button>
        <button
          type="button" className="button primary" disabled={!valid.length}
          onClick={async () => {
            if (await run(() => api.importInterns(valid.map((r) => r.draft)), `已匯入 ${valid.length} 筆（測試資料）`)) onClose()
          }}
        >
          匯入{valid.length ? ` ${valid.length} 筆` : ''}
        </button>
      </footer>
    </Dialog>
  )
}
