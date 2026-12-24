import type { Intern, InternDraft } from './types'

const REQUIRED_HEADERS = ['實習編號', '姓名', '實習班級'] as const
export const ROSTER_HEADERS = [...REQUIRED_HEADERS, '就讀學校', '手機', 'Email', '同意公開'] as const
export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export type ImportAction = 'create' | 'update' | 'error'
export interface ImportRow {
  /** Excel 中的列號，方便使用者回頭修正 */
  line: number
  draft: InternDraft
  action: ImportAction
  errors: string[]
}

export function validateDraft(d: InternDraft): string[] {
  const errors: string[] = []
  if (!d.code) errors.push('缺少實習編號')
  else if (!/^[A-Za-z0-9-]{2,20}$/.test(d.code)) errors.push('實習編號限英數字與連字號，2 至 20 字')
  if (!d.name) errors.push('缺少姓名')
  else if (d.name.length > 30) errors.push('姓名過長')
  if (!d.className) errors.push('缺少實習班級')
  else if (!/^[1-6]\d{2}$/.test(d.className)) errors.push('班級須為三碼，例如 101')
  if (d.phone && !/^09\d{8}$/.test(d.phone)) errors.push('手機須為 09 開頭的 10 碼數字')
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) errors.push('Email 格式不正確')
  return errors
}

const text = (v: unknown) => (v == null ? '' : String(v).normalize('NFKC').trim())

export function normalizePhone(v: unknown): string {
  const digits = text(v).replace(/[\s()-]/g, '')
  // Excel 將手機存成數字時會吃掉開頭的 0
  return /^9\d{8}$/.test(digits) ? `0${digits}` : digits
}

export function parseRoster(
  sheet: readonly (readonly unknown[])[], existing: Intern[],
): { rows: ImportRow[]; fatal?: string } {
  const header = (sheet[0] ?? []).map(text)
  const missing = REQUIRED_HEADERS.filter((h) => !header.includes(h))
  if (missing.length) {
    return { rows: [], fatal: `第一列缺少欄位：${missing.join('、')}。請使用名冊範本。` }
  }
  const body = sheet.slice(1)
    .map((cells, i) => ({ cells, line: i + 2 }))
    .filter(({ cells }) => cells.some((c) => text(c)))
  if (!body.length) return { rows: [], fatal: '檔案中沒有名冊資料，請從第二列開始填寫。' }
  if (body.length > MAX_IMPORT_ROWS) return { rows: [], fatal: `單次最多匯入 ${MAX_IMPORT_ROWS} 筆。` }

  const codes = new Set(existing.map((i) => i.code.toUpperCase()))
  const firstLine = new Map<string, number>()
  const rows = body.map(({ cells, line }): ImportRow => {
    const cell = (h: (typeof ROSTER_HEADERS)[number]) => cells[header.indexOf(h)]
    const has = (h: (typeof ROSTER_HEADERS)[number]) => header.includes(h)
    const consent = text(cell('同意公開'))
    const draft: InternDraft = {
      code: text(cell('實習編號')).toUpperCase(),
      name: text(cell('姓名')),
      className: text(cell('實習班級')),
      // 檔案沒有的欄位不帶入，更新時保留原值
      ...(has('就讀學校') && { university: text(cell('就讀學校')) }),
      ...(has('手機') && { phone: normalizePhone(cell('手機')) }),
      ...(has('Email') && { email: text(cell('Email')) }),
      // 必須明確填「是」才公開；空白視為未同意
      ...(has('同意公開') && { publicConsent: consent === '是' }),
    }
    const errors = validateDraft(draft)
    if (consent && consent !== '是' && consent !== '否') errors.push('同意公開請填「是」或「否」')
    const seen = firstLine.get(draft.code)
    if (draft.code && seen) errors.push(`實習編號與第 ${seen} 列重複`)
    else if (draft.code) firstLine.set(draft.code, line)
    return { line, draft, errors, action: errors.length ? 'error' : codes.has(draft.code) ? 'update' : 'create' }
  })
  return { rows }
}

export const maskPhone = (p?: string) => (p ? `${p.slice(0, 4)}-***-${p.slice(-3)}` : '未提供')
export const formatPhone = (p?: string) => (p ? p.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1-$2-$3') : '未提供')
