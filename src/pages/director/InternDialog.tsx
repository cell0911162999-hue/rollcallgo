import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { validateDraft } from '../../domain/roster'
import type { Intern, InternDraft } from '../../domain/types'
import { useApp } from '../../state/AppState'

export function InternDialog({ intern, onClose }: { intern?: Intern; onClose(): void }) {
  const { api, run } = useApp()
  const [draft, setDraft] = useState<InternDraft>({ className: intern?.className ?? '', name: intern?.name ?? '' })
  const [active, setActive] = useState(!intern?.inactiveSince)
  const [errors, setErrors] = useState<string[]>([])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const clean = { className: draft.className.trim(), name: draft.name.trim() }
    const found = validateDraft(clean)
    setErrors(found)
    if (found.length) return
    const saved = await run(async () => {
      await api.saveIntern(clean, intern?.id)
      if (intern && active !== !intern.inactiveSince) await api.setInternActive(intern.id, active)
    }, intern ? '已儲存' : `已新增${clean.name}`)
    if (saved) onClose()
  }

  return (
    <Dialog title={intern ? '編輯實習生' : '新增實習生'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="dialog-body">
          {errors.length > 0 && <ul className="error-box" role="alert">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          <label className="field">
            <span>實習班級</span>
            <input value={draft.className} inputMode="numeric" placeholder="101" aria-required autoComplete="off" onChange={(e) => setDraft({ ...draft, className: e.target.value })} />
          </label>
          <label className="field">
            <span>姓名</span>
            <input value={draft.name} aria-required autoComplete="off" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          {intern && (
            <label className="switch">
              <span>啟用<small>停用後不列入點名，也不出現在簽到頁</small></span>
              <input type="checkbox" role="switch" checked={active} onChange={(e) => setActive(e.target.checked)} />
            </label>
          )}
        </div>
        <footer className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>取消</button>
          <button type="submit" className="button primary">{intern ? '儲存' : '新增'}</button>
        </footer>
      </form>
    </Dialog>
  )
}
