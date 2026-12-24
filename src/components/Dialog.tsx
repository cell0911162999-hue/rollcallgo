import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

/** 手機為底部操作面板，較寬的螢幕置中。以原生 dialog 實作，焦點鎖定與 Esc 關閉由瀏覽器處理 */
export function Dialog({ title, onClose, wide, dismissable, children }: {
  title: string
  onClose(): void
  wide?: boolean
  /** 點背景即關閉；有未儲存內容時不應開啟 */
  dismissable?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    // 面板開啟時底下的頁面不捲動
    document.documentElement.classList.add('modal-open')
    return () => document.documentElement.classList.remove('modal-open')
  }, [])
  return (
    <dialog
      ref={ref} className={wide ? 'dialog dialog-wide' : 'dialog'} aria-labelledby={titleId}
      onClick={(e) => { if (dismissable && e.target === e.currentTarget) onClose() }}
      onCancel={(e) => {
        // 檔案選擇器的 cancel 事件會冒泡，只處理 dialog 本身
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        onClose()
      }}
    >
      <header className="dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="關閉">
          <X size={20} aria-hidden />
        </button>
      </header>
      {children}
    </dialog>
  )
}
