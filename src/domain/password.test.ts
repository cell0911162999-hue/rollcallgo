import { expect, it } from 'vitest'
import { validatePassword } from './password'

it('共用密碼至少 8 個字，且不能太好猜', () => {
  for (const p of ['minzu-2027-go', '早安民族國小實習', '48291375']) expect(validatePassword(p), p).toBeNull()
  for (const p of ['', '482913', '11111111', '12345678', '87654321', '12121212']) expect(validatePassword(p), p).toBeTruthy()
})
