import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { FLOWERS, type FlowerId } from '../../domain/garden'
import { Dialog } from '../Dialog'
import { PlantIllustration } from './PlantIllustration'

/** 選種：平時只有一行邀請，點開後在同一個面板內看完八種花。不選直接關閉即可 */
export function SeedPicker({ onPlant, busy = false, error }: { onPlant(flower: FlowerId): void; busy?: boolean; error?: string | null }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<FlowerId | null>(null)
  const flower = FLOWERS.find((f) => f.id === picked)
  return (
    <>
      <button type="button" className="garden-row" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <PlantIllustration flower="daisy" stage="sprout" small /><span>選一顆屬於你的種子</span><ChevronRight size={18} aria-hidden />
      </button>
      {open && (
        <Dialog title="選一顆屬於你的種子" onClose={() => { if (!busy) setOpen(false) }} dismissable>
          <form className="garden dialog-body" onSubmit={(e) => { e.preventDefault(); if (flower) onPlant(flower.id) }}>
            <fieldset className="seeds" disabled={busy}>
              <legend className="sr-only">花種</legend>
              {FLOWERS.map((f) => (
                <label key={f.id}>
                  <input type="radio" name="flower" value={f.id} checked={picked === f.id} onChange={() => setPicked(f.id)} />
                  <span><PlantIllustration flower={f.id} stage="bloom" /><strong>{f.name}</strong></span>
                </label>
              ))}
            </fieldset>
            <p className="seed-meaning" aria-live="polite">{flower ? `${flower.name}：${flower.meaning}` : '選一種喜歡的花'}</p>
            <button type="submit" className="button primary large" disabled={!flower || busy}>{busy ? '種下中' : '種下我的花'}</button>
            {error && <p className="garden-error" role="alert">{error}</p>}
            <p className="hint">種下後不能更換。花種會出現在共同花園，不公開姓名或個人出勤。</p>
          </form>
        </Dialog>
      )}
    </>
  )
}
