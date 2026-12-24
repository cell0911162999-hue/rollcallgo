import type { Intern, InternDraft } from './types'

/** 名冊範本的全部欄位。其他欄位一律略過，不讀入也不送出 */
export const ROSTER_HEADERS = ['實習班級', '姓名'] as const
export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export type ImportAction = 'create' | 'exists' | 'error'
export interface ImportRow {
  /** Excel 中的列號，方便使用者回頭修正 */
  line: number
  draft: InternDraft
  action: ImportAction
  /** 錯誤原因，或匯入前應確認的提醒 */
  notes: string[]
}

export function validateDraft(d: InternDraft): string[] {
  const errors: string[] = []
  if (!d.className) errors.push('缺少實習班級')
  else if (!/^[1-6]\d{2}$/.test(d.className)) errors.push('班級須為三碼，例如 101')
  if (!d.name) errors.push('缺少姓名')
  else if (d.name.length > 30) errors.push('姓名過長')
  else if (/@|\d{4}/.test(d.name)) errors.push('姓名欄只能填姓名')
  return errors
}

const text = (v: unknown) => (v == null ? '' : String(v).normalize('NFKC').trim())
const key = (d: InternDraft) => `${d.className}|${d.name}`

export function parseRoster(
  sheet: readonly (readonly unknown[])[], existing: Intern[],
): { rows: ImportRow[]; ignored: string[]; fatal?: string } {
  const header = (sheet[0] ?? []).map(text)
  const ignored = header.filter((h) => h && !(ROSTER_HEADERS as readonly string[]).includes(h))
  const fail = (fatal: string) => ({ rows: [], ignored, fatal })
  const missing = ROSTER_HEADERS.filter((h) => !header.includes(h))
  if (missing.length) return fail(`第一列缺少欄位：${missing.join('、')}。請使用名冊範本。`)

  // 只取兩個必要欄位，其餘內容不進入後續流程
  const classColumn = header.indexOf('實習班級')
  const nameColumn = header.indexOf('姓名')
  const body = sheet.slice(1)
    .map((cells, i) => ({ line: i + 2, draft: { className: text(cells[classColumn]), name: text(cells[nameColumn]) } }))
    .filter(({ draft }) => draft.className || draft.name)
  if (!body.length) return fail('檔案中沒有名冊資料，請從第二列開始填寫。')
  if (body.length > MAX_IMPORT_ROWS) return fail(`單次最多匯入 ${MAX_IMPORT_ROWS} 筆。`)

  const known = new Map(existing.map((i) => [key(i), i]))
  const firstLine = new Map<string, number>()
  const rows = body.map(({ line, draft }): ImportRow => {
    const errors = validateDraft(draft)
    const seen = firstLine.get(key(draft))
    if (seen) errors.push(`與第 ${seen} 列重複`)
    else firstLine.set(key(draft), line)
    if (errors.length) return { line, draft, action: 'error', notes: errors }
    const match = known.get(key(draft))
    if (match) return { line, draft, action: 'exists', notes: match.inactiveSince ? ['目前已停用，可到名冊重新啟用'] : [] }
    const other = existing.find((i) => i.name === draft.name)
    return { line, draft, action: 'create', notes: other ? [`${other.className} 班已有同名者。若是調班，請改在名冊編輯`] : [] }
  })
  return { rows, ignored }
}
