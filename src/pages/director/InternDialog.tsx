import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { normalizePhone, validateDraft } from '../../domain/roster'
import type { Intern, InternDraft } from '../../domain/types'
import { useApp } from '../../state/AppState'

type TextKey = Exclude<keyof InternDraft, 'publicConsent'>

const FIELDS: { key: TextKey; label: string; type?: string; required?: boolean; placeholder?: string }[] = [
  { key: 'code', label: '實習編號', required: true, placeholder: 'T101-3' },
  { key: 'name', label: '姓名', required: true },
  { key: 'className', label: '實習班級', required: true, placeholder: '101' },
  { key: 'university', label: '就讀學校' },
  { key: 'phone', label: '手機', type: 'tel', placeholder: '0900000000' },
  { key: 'email', label: 'Email', type: 'email' },
]

export function InternDialog({ intern, onClose }: { intern?: Intern; onClose(): void }) {
  const { api, run } = useApp()
  const [draft, setDraft] = useState<InternDraft>({
    code: intern?.code ?? '', name: intern?.name ?? '', className: intern?.className ?? '',
    university: intern?.university ?? '', phone: intern?.phone ?? '', email: intern?.email ?? '',
    publicConsent: intern?.publicConsent ?? false,
  })
  const [errors, setErrors] = useState<string[]>([])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const clean: InternDraft = {
      code: draft.code.trim().toUpperCase(), name: draft.name.trim(), className: draft.className.trim(),
      university: draft.university?.trim(), phone: normalizePhone(draft.phone), email: draft.email?.trim(),
      publicConsent: draft.publicConsent,
    }
    const found = validateDraft(clean)
    setErrors(found)
    if (found.length) return
    if (await run(() => api.saveIntern(clean, intern?.id), intern ? `已儲存${clean.name}的資料` : `已新增${clean.name}`)) onClose()
  }

  return (
    <Dialog title={intern ? '編輯實習生' : '新增實習生'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="dialog-body form-grid">
          {errors.length > 0 && (
            <ul className="error-box" role="alert">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          {FIELDS.map((f) => (
            <label key={f.key} className="field">
              <span>{f.label}{f.required && <em>必填</em>}</span>
              <input
                type={f.type ?? 'text'} value={draft[f.key] ?? ''} placeholder={f.placeholder}
                aria-required={f.required} autoComplete="off"
                onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
              />
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={draft.publicConsent} onChange={(e) => setDraft({ ...draft, publicConsent: e.target.checked })} />
            <span>本人同意在簽到頁公開姓名及班級</span>
          </label>
          <p className="hint">未同意者不會出現在簽到頁的選單，須由主任補登。</p>
          <p className="hint">原型階段請只輸入虛構資料。</p>
        </div>
        <footer className="dialog-footer">
          <button type="button" className="button" onClick={onClose}>取消</button>
          <button type="submit" className="button primary">{intern ? '儲存' : '新增'}</button>
        </footer>
      </form>
    </Dialog>
  )
}
