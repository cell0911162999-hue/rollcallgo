const KEY = 'rollcallgo:last-selection'

export interface LastSelection {
  className: string
  internId: string
}

/**
 * 只為了少選兩次選單，不是身分憑證：任何人都能修改，後端也不會收到或信任它。
 * 瀏覽器停用儲存空間時安靜略過。
 */
export const lastSelection = {
  read(): LastSelection | null {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      if (value && typeof value === 'object' && 'className' in value && 'internId' in value) {
        return { className: String(value.className), internId: String(value.internId) }
      }
    } catch { /* 內容損毀或無法存取 */ }
    return null
  },
  save(value: LastSelection) {
    try { localStorage.setItem(KEY, JSON.stringify(value)) } catch { /* 無法儲存 */ }
  },
  clear() {
    try { localStorage.removeItem(KEY) } catch { /* 無法存取 */ }
  },
}
