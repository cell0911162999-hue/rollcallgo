import { expect, it } from 'vitest'
import { validatePin } from './pin'

it('6 碼須為 6 位數字，且不是連號或相同數字', () => {
  for (const pin of ['482913', '000001', '112233']) expect(validatePin(pin), pin).toBeNull()
  for (const pin of ['', '12345', '1234567', 'abcdef', '４８２９１３', '111111', '123456', '654321', '567890']) expect(validatePin(pin), pin).toBeTruthy()
})
