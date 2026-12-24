import { soundOff } from './deviceStorage'

/**
 * 簽到成功的音效與震動。音效即時合成，不需下載檔案。
 * iPhone 的瀏覽器不支援網頁震動；裝置不支援或被系統阻擋時安靜略過，不影響簽到。
 */
let audio: AudioContext | null = null

/** 手機只允許在點按當下啟用聲音，因此按下簽到時先準備，等伺服器確認後才播放 */
export function prepareFeedback() {
  if (soundOff.read()) return
  try {
    // ambient：依 iPhone 靜音鍵靜音，也不會中斷正在播放的音樂
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'ambient'
    audio ??= new AudioContext()
    void audio.resume().catch(() => {})
  } catch { audio = null }
}

export function playSuccess() {
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.([30, 60, 50])
  // 尚未啟用時不排入播放，避免稍後突然出聲
  if (soundOff.read() || audio?.state !== 'running') return
  const start = audio.currentTime + 0.02
  for (const [i, frequency] of [659.25, 987.77].entries()) {
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    const at = start + i * 0.12
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0, at)
    volume.gain.linearRampToValueAtTime(0.16, at + 0.015)
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.5)
  }
}
