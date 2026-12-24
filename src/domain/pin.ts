/** 太容易猜到的 6 碼不接受。須與資料庫 private.is_pin 一致 */
export function validatePin(pin: string): string | null {
  if (!/^\d{6}$/.test(pin)) return '請輸入 6 位數字'
  if (/^(.)\1{5}$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin)) return '請不要使用連號或相同數字'
  return null
}
