import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { parseRoster, type ImportAction, type ImportRow } from '../../domain/roster'
import { downloadRosterTemplate, readRosterFile } from '../../services/excel'
import { useApp, useData } from '../../state/AppState'

const ACTION_LABEL: Record<ImportAction, string> = { create: '新增', exists: '已在名冊', error: '有誤' }

export function ImportDialog({ onClose }: { onClose(): void }) {
  const { api, run, server: { demo } } = useApp()
  const { interns, environment } = useData()
  const [preview, setPreview] = useState<{ source: string; rows: ImportRow[]; ignored: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function show(source: string, sheet: unknown[][]) {
    const { rows, ignored, fatal } = parseRoster(sheet, interns)
    setError(fatal ?? null)
    setPreview(fatal ? null : { source, rows, ignored })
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

  const valid = preview?.rows.filter((r) => r.action === 'create') ?? []
  const count = (a: ImportAction) => preview?.rows.filter((r) => r.action === a).length ?? 0

  return (
    <Dialog title="匯入 Excel 名冊" onClose={onClose} wide>
      <div className="dialog-body">
        <p>只需要兩個欄位：實習班級、姓名。其他欄位不會讀入。</p>
        {environment === 'test' && <p className="hint">目前是測試環境，請勿選擇真實名冊。</p>}
        <div className="import-actions">
          <label className={busy ? 'button primary file-button disabled' : 'button primary file-button'}>
            {busy ? '讀取中' : preview ? '改選其他檔案' : '選擇 .xlsx 檔'}
            <input
              type="file" accept=".xlsx" disabled={busy}
              onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }}
            />
          </label>
          {demo && (
            <button type="button" className="button secondary" onClick={() => show('虛構示範名冊', demo.sampleImport)}>
              載入示範名冊
            </button>
          )}
          <button type="button" className="button secondary" onClick={() => void run(downloadRosterTemplate, '已下載範本')}>
            下載範本
          </button>
        </div>
        {error && <p className="error-box" role="alert">{error}</p>}
        {preview && (
          <>
            <p aria-live="polite" className="import-summary">
              <strong>{preview.source}</strong>：新增 {count('create')} 筆、已在名冊 {count('exists')} 筆、有誤 {count('error')} 筆
            </p>
            {preview.ignored.length > 0 && <p className="notice">已略過欄位：{preview.ignored.join('、')}</p>}
            <ul className="import-list" aria-label="匯入預覽">
              {preview.rows.map((r) => (
                <li key={r.line} className={`import-${r.action}`}>
                  <span>{r.draft.className || '—'}　{r.draft.name || '—'}</span>
                  <strong>{ACTION_LABEL[r.action]}</strong>
                  {r.notes.length > 0 && <small>第 {r.line} 列：{r.notes.join('；')}</small>}
                </li>
              ))}
            </ul>
            {count('error') > 0 && <p className="hint">有誤的列不會匯入，修正後可再次匯入。</p>}
          </>
        )}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>取消</button>
        <button
          type="button" className="button primary" disabled={!valid.length}
          onClick={async () => {
            if (await run(() => api.importInterns(valid.map((r) => r.draft)), `已匯入 ${valid.length} 筆`)) onClose()
          }}
        >
          匯入{valid.length ? ` ${valid.length} 筆` : ''}
        </button>
      </footer>
    </Dialog>
  )
}
