import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

/** 以原生 dialog 實作，焦點鎖定與 Esc 關閉由瀏覽器處理 */
export function Dialog({ title, onClose, wide, children }: {
  title: string
  onClose(): void
  wide?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref} className={wide ? 'dialog dialog-wide' : 'dialog'} aria-labelledby={titleId}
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
