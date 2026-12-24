import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import type { Director } from '../../domain/types'
import { useApp, useData } from '../../state/AppState'

/** 三位主任權限相同，可互相產生啟用碼與停用手機 */
export function DirectorsSection() {
  const { directors } = useData()
  const [openId, setOpenId] = useState<string | null>(null)
  const open = directors.find((d) => d.id === openId)
  return (
    <section aria-labelledby="directors-title">
      <h2 id="directors-title" className="section-title">主任</h2>
      <ul className="director-list">
        {directors.map((d) => (
          <li key={d.id}>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpenId(d.id)}>
              <strong>{d.title}{d.self && '（你）'}</strong>
              <span>{d.devices ? `${d.devices} 支手機` : '尚未啟用'}</span>
              <ChevronRight size={20} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {open && <DirectorDialog director={open} onClose={() => setOpenId(null)} />}
    </section>
  )
}

function DirectorDialog({ director, onClose }: { director: Director; onClose(): void }) {
  const { api, run } = useApp()
  const [title, setTitle] = useState(director.title)
  const [code, setCode] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (confirming) return (
    <Dialog title={`停用${director.title}的手機`} onClose={onClose}>
      <div className="dialog-body">
        <p>{director.devices} 支手機將立即登出，要重新啟用才能使用。</p>
        {director.self && <p>這包含你正在使用的手機。</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={() => setConfirming(false)}>取消</button>
        <button type="button" className="button danger" onClick={async () => { if (await run(() => api.revokeDevices(director.id), '已停用')) onClose() }}>確認停用</button>
      </footer>
    </Dialog>
  )

  return (
    <Dialog title={director.title} onClose={onClose}>
      <div className="dialog-body">
        {code ? (
          <div className="activation" role="status">
            <p>{director.title}的啟用碼</p>
            <strong>{code}</strong>
            <p className="hint">24 小時內有效，只能用一次。關閉後不再顯示，請只交給本人。</p>
          </div>
        ) : (
          <>
            <form className="field" onSubmit={(e) => { e.preventDefault(); void run(() => api.renameDirector(director.id, title), '已更改職稱') }}>
              <label htmlFor="director-title">職稱（請勿填寫姓名）</label>
              <span className="inline-add">
                <input id="director-title" value={title} maxLength={20} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
                <button type="submit" className="button secondary" disabled={!title.trim() || title.trim() === director.title}>儲存</button>
              </span>
            </form>
            <button
              type="button" className="button primary large"
              onClick={() => void run(async () => setCode(await api.issueActivation(director.id)))}
            >產生啟用碼</button>
            <p className="hint">新手機第一次使用時需要啟用碼。</p>
            {director.devices > 0 && <button type="button" className="button danger" onClick={() => setConfirming(true)}>停用手機</button>}
          </>
        )}
      </div>
    </Dialog>
  )
}
