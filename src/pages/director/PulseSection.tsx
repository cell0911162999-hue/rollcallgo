import { X } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { Face } from '../../components/Faces'
import { MIN_MOOD_RESPONSES, nearestMood } from '../../domain/mood'
import { useApp, useData } from '../../state/AppState'

/** 今日心情平均與打氣留言。沒有人回覆時不顯示 */
export function PulseSection({ today }: { today: string }) {
  const { api, run } = useApp()
  const { pulse, retention } = useData()
  const [removing, setRemoving] = useState<{ id: string; body: string } | null>(null)
  if (pulse.date !== today || (!pulse.responses && !pulse.messages.length)) return null
  const mood = pulse.average === null ? null : nearestMood(pulse.average)

  return (
    <section className="pulse" aria-labelledby="pulse-title">
      {pulse.responses > 0 && (
        <div className="pulse-mood">
          <h2 id="pulse-title">今日心情</h2>
          {mood
            ? <p><Face score={mood.score} size={24} /><strong>{pulse.average!.toFixed(1)}</strong><span>/ 5 · {pulse.responses} 人回覆</span></p>
            : <p><span>{pulse.responses} 人回覆，滿 {MIN_MOOD_RESPONSES} 人後顯示平均</span></p>}
        </div>
      )}
      {pulse.messages.length > 0 && (
        <details className="disclosure">
          <summary id={pulse.responses ? undefined : 'pulse-title'}>打氣留言 <span className="hint">{pulse.messages.length} 則</span></summary>
          <ul className="wall">
            {pulse.messages.map((m) => (
              <li key={m.id}>
                <span>{m.body}</span>
                {!retention.archivedAt && <button type="button" className="icon-button" aria-label={`移除留言：${m.body}`} onClick={() => setRemoving(m)}><X size={18} aria-hidden /></button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {removing && (
        <Dialog title="移除這則留言？" onClose={() => setRemoving(null)} dismissable>
          <div className="dialog-body"><p>{removing.body}</p><p className="hint">移除後無法復原。留言不記錄作者。</p></div>
          <footer className="dialog-footer">
            <button type="button" className="button" onClick={() => setRemoving(null)}>取消</button>
            <button type="button" className="button primary" onClick={async () => { if (await run(() => api.removeMessage(removing.id), '已移除留言')) setRemoving(null) }}>移除</button>
          </footer>
        </Dialog>
      )}
    </section>
  )
}
