import { ChevronLeft } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { AppMode } from '../domain/types'
import { gardenKeepsake, journeyKeepsakes, lastSelection } from '../services/deviceStorage'
import { receiptMemory } from '../services/receiptMemory'
import { useApp } from '../state/AppState'
import { Dialog } from './Dialog'
import { PrototypeTag } from './PrototypeTools'

/** 免登入頁面的共用版面：品牌名稱、內容、頁尾 */
export function PublicShell({ children, environment, back, onForget }: { children: ReactNode; environment?: AppMode; back?: boolean; onForget?(): void }) {
  const [privacy, setPrivacy] = useState(false)
  return (
    <div className="public">
      <header className={back ? 'brand has-back' : 'brand'}>{back && <BackButton />}<Link to="/">RollCall GO!</Link></header>
      {children}
      <footer className="public-footer">
        <button type="button" className="text-button" aria-haspopup="dialog" onClick={() => setPrivacy(true)}>隱私說明</button>
        <PrototypeTag environment={environment} />
      </footer>
      {privacy && <PrivacyDialog onClose={() => setPrivacy(false)} onForget={onForget} />}
    </div>
  )
}

/** 回到上一頁；直接從網址開啟、沒有上一頁時回到首頁 */
function BackButton() {
  const { key } = useLocation()
  const navigate = useNavigate()
  return (
    <button type="button" className="back-button" aria-label="返回上一頁" onClick={() => { if (key === 'default') navigate('/'); else navigate(-1) }}>
      <ChevronLeft size={20} aria-hidden />返回
    </button>
  )
}

function PrivacyDialog({ onClose, onForget }: { onClose(): void; onForget?(): void }) {
  const { notify } = useApp()
  return (
    <Dialog title="隱私說明" onClose={onClose} dismissable>
      <div className="dialog-body">
        <p>本系統僅使用姓名、實習班級及必要出勤紀錄，作為雙語教學實習出勤管理之用。</p>
        <p>簽到後的心情、留言與種花都是選填。心情只累計人數，留言不記錄作者。留言會讓當日簽到的人與主任看到。</p>
        <p>選擇的花種會出現在共同花園，不顯示是誰種的，也不公開個人出勤。</p>
        <p className="hint">這台裝置會記住上次選擇的人、簽到日期與花園，方便下次簽到及顯示旅程紀念。這些內容只留在裝置上。</p>
        <button
          type="button" className="button secondary"
          onClick={() => {
            lastSelection.clear()
            journeyKeepsakes.clear()
            gardenKeepsake.clear()
            receiptMemory.clear()
            onForget?.()
            notify('已清除這台裝置的記錄')
            onClose()
          }}
        >清除這台裝置的記錄</button>
      </div>
    </Dialog>
  )
}
