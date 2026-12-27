import { useState } from 'react'
import { FLOWERS, flowerName, type FlowerId } from '../../domain/garden'
import { PlantIllustration } from './PlantIllustration'

/** 選種：自由改選，按下「種下我的花」後再確認一次才鎖定 */
export function SeedPicker({ onPlant, onSkip }: { onPlant(flower: FlowerId): void; onSkip(): void }) {
  const [flower, setFlower] = useState<FlowerId | null>(null)
  const [confirming, setConfirming] = useState(false)
  if (flower && confirming) {
    return (
      <div className="seed-confirm" aria-live="polite">
        <PlantIllustration flower={flower} stage="bloom" />
        <p>要種下{flowerName(flower)}嗎？<small>種下後就不能更換。</small></p>
        <button type="button" className="button primary large" onClick={() => onPlant(flower)}>確定種下</button>
        <button type="button" className="text-button" onClick={() => setConfirming(false)}>重新選擇</button>
      </div>
    )
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); setConfirming(true) }}>
      <fieldset className="seeds">
        <legend>選一顆屬於你的種子</legend>
        {FLOWERS.map((f) => (
          <label key={f.id}>
            <input type="radio" name="flower" value={f.id} checked={flower === f.id} onChange={() => setFlower(f.id)} />
            <span><PlantIllustration flower={f.id} stage="bloom" /><strong>{f.name}</strong><small>{f.meaning}</small></span>
          </label>
        ))}
      </fieldset>
      <p className="hint">花種將出現在共同花園，不公開姓名或個人出勤。</p>
      <button type="submit" className="button primary large" disabled={!flower}>種下我的花</button>
      <button type="button" className="text-button" onClick={onSkip}>略過</button>
    </form>
  )
}
