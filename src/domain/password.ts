export const MIN_PASSWORD = 8

/** 網址是公開的，共用密碼不能太短或太好猜 */
export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `密碼至少 ${MIN_PASSWORD} 個字`
  if (new Set(password).size < 4 || '01234567890'.includes(password) || '09876543210'.includes(password)) return '這組密碼太好猜，請換一組'
  return null
}
