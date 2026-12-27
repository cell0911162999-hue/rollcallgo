import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_MESSAGE, MOODS, validateMessage, type MoodScore } from '../domain/mood'
import { NetworkError } from '../services/api'
import { useApp } from '../state/AppState'
import { Face } from './Faces'

export type AfterStep = { kind: 'mood' } | { kind: 'message'; mood?: MoodScore } | { kind: 'wall'; messages: string[] } | { kind: 'done' }

/** 簽到後選填的心情與打氣留言，一次只顯示一步，隨時可以略過。簽到此時已經完成，不受影響 */
export function AfterCheckIn({ requestId, initial = { kind: 'mood' }, onStep }: { requestId: string; initial?: AfterStep; onStep(step: AfterStep): void }) {
  const { server } = useApp()
  const [step, setStep] = useState(initial)
  const first = useRef(step)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  // 換到下一步時移動焦點，螢幕報讀器才會接著讀；一開始不搶走簽到成功的焦點
  useEffect(() => { if (step !== first.current) heading.current?.focus({ preventScroll: true }) }, [step])

  /** 記下進度，從花園或旅程返回時不會重問 */
  function go(next: AfterStep) {
    setStep(next)
    onStep(next)
  }

  async function submit(action: () => Promise<AfterStep>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      go(await action())
    } catch (reason) {
      setError(reason instanceof NetworkError || !(reason instanceof Error) ? '沒有送出，請再試一次' : reason.message)
    }
    setBusy(false)
  }
  const skip = (next: AfterStep) => () => { setError(null); go(next) }

  function send(e: FormEvent) {
    e.preventDefault()
    const invalid = validateMessage(text)
    if (invalid) return setError(invalid)
    void submit(async () => ({ kind: 'wall', messages: await server.public.sendMessage(requestId, text.trim()) }))
  }

  if (step.kind === 'done') return null
  return (
    <section className="after" aria-labelledby="after-title">
      {step.kind === 'mood' && (
        <>
          <h2 id="after-title">今天心情如何？</h2>
          <div className="moods" role="group" aria-labelledby="after-title">
            {MOODS.map(({ score, label }) => (
              <button
                key={score} type="button" disabled={busy}
                onClick={() => void submit(async () => {
                  await server.public.sendMood(requestId, score)
                  return { kind: 'message', mood: score }
                })}
              ><Face score={score} size={36} /><span>{label}</span></button>
            ))}
          </div>
          <p className="hint">主任只會看到大家的平均<button type="button" className="text-button" disabled={busy} onClick={skip({ kind: 'message' })}>略過</button></p>
        </>
      )}
      {step.kind === 'message' && (
        <form onSubmit={send} noValidate>
          {step.mood === 1 && <p>謝謝你告訴我們。需要時，找主任或信任的人聊聊。</p>}
          <h2 id="after-title" ref={heading} tabIndex={-1}>留句話，為大家打氣</h2>
          <input
            aria-labelledby="after-title" aria-describedby="after-hint" value={text} maxLength={MAX_MESSAGE} autoComplete="off" enterKeyHint="send"
            onChange={(e) => { setText(e.target.value); setError(null) }}
          />
          <p className="hint" id="after-hint">不顯示姓名。今天簽到的夥伴與主任都看得到，請不要寫個人資料。</p>
          <div className="after-actions">
            <button type="button" className="button" disabled={busy} onClick={skip({ kind: 'done' })}>略過</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? '送出中' : '送出'}</button>
          </div>
        </form>
      )}
      {step.kind === 'wall' && (
        <>
          <h2 id="after-title" ref={heading} tabIndex={-1}>今天的打氣牆</h2>
          <ul className="wall">{step.messages.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </>
      )}
      {error && <p className="after-error" role="alert">{error}</p>}
    </section>
  )
}
