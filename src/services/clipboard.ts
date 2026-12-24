import { useApp } from '../state/AppState'

/** 複製並提示結果；瀏覽器不允許時請使用者手動選取 */
export function useCopy() {
  const { notify } = useApp()
  return async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(`已複製${label}`)
    } catch {
      notify('瀏覽器不允許複製，請手動選取文字')
    }
  }
}
