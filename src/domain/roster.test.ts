import { expect, it } from 'vitest'
import { createMockSnapshot, SAMPLE_IMPORT } from '../data/mock'
import { parseRoster } from './roster'

const { interns } = createMockSnapshot()

it('示範名冊分類為新增、已在名冊與有誤', () => {
  const { rows } = parseRoster(SAMPLE_IMPORT, interns)
  expect(rows.map((r) => r.action)).toEqual(['create', 'create', 'exists', 'error', 'error', 'error'])
  expect(rows[5]!.notes).toEqual(['與第 2 列重複'])
  expect(rows[4]!.line).toBe(6)
})
it('多餘的個資欄位只回報欄名，內容不讀入', () => {
  const result = parseRoster([['姓名', '手機', '實習班級', 'LINE ID'], ['甲', '0900000001', 101, 'abc']], interns)
  expect(result.ignored).toEqual(['手機', 'LINE ID'])
  expect(result.rows[0]!.draft).toEqual({ name: '甲', className: '101' })
  expect(JSON.stringify(result)).not.toMatch(/0900000001|abc/)
})
it('姓名欄誤填電話或信箱時退回', () => {
  const { rows } = parseRoster([['實習班級', '姓名'], ['101', '０９０００００００１'], ['101', 'a@example.com']], interns)
  expect(rows.every((r) => r.action === 'error')).toBe(true)
})
it('其他班已有同名者時提醒可能是調班', () => {
  const { rows } = parseRoster([['實習班級', '姓名'], ['201', '林予安']], interns)
  expect(rows[0]).toMatchObject({ action: 'create', notes: [expect.stringContaining('101 班已有同名者')] })
})
it('缺少欄位或沒有資料時整份退回', () => {
  expect(parseRoster([['姓名']], interns).fatal).toContain('實習班級')
  expect(parseRoster([], interns).fatal).toBeTruthy()
  expect(parseRoster([['實習班級', '姓名'], [null, ' ']], interns).fatal).toContain('沒有名冊資料')
})
