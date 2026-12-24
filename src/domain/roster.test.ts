import { expect, it } from 'vitest'
import { createMockSnapshot, SAMPLE_IMPORT } from '../data/mock'
import { normalizePhone, parseRoster } from './roster'

const { interns } = createMockSnapshot()

it('示範名冊分類為新增、更新與有誤', () => {
  const { rows } = parseRoster(SAMPLE_IMPORT, interns)
  expect(rows.map((r) => r.action)).toEqual(['create', 'create', 'update', 'error', 'error'])
  expect(rows[4]!.errors).toHaveLength(3) // 班級、手機、編號重複
  expect(rows[4]!.line).toBe(6)
})
it('補回 Excel 吃掉的手機開頭 0，並接受全形數字', () => {
  expect(normalizePhone(900000103)).toBe('0900000103')
  expect(normalizePhone('0900-000 103')).toBe('0900000103')
  expect(normalizePhone('０９０００００１０３')).toBe('0900000103')
})
it('缺少欄位或沒有資料時整份退回', () => {
  expect(parseRoster([['姓名']], interns).fatal).toContain('實習編號')
  expect(parseRoster([], interns).fatal).toBeTruthy()
  expect(parseRoster([SAMPLE_IMPORT[0]!, [null, ' ']], interns).fatal).toContain('沒有名冊資料')
})
it('只有三個必要欄位也可匯入，缺少的欄位不帶入', () => {
  const { rows } = parseRoster([['實習編號', '姓名', '實習班級'], ['T1', '甲', 101]], interns)
  expect(rows[0]).toMatchObject({ action: 'create', draft: { code: 'T1', name: '甲', className: '101' } })
  expect(rows[0]!.draft).not.toHaveProperty('email')
})
it('只有明確填「是」才視為同意公開', () => {
  const head = ['實習編號', '姓名', '實習班級', '同意公開']
  const { rows } = parseRoster([head, ['T1', '甲', '101', '是'], ['T2', '乙', '101', ''], ['T3', '丙', '101', '好']], interns)
  expect(rows.map((r) => r.draft.publicConsent)).toEqual([true, false, false])
  expect(rows[2]!.action).toBe('error')
})
