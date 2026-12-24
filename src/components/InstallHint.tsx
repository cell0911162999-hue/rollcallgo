import { isStandalone, useInstallPrompt } from '../services/pwa'

export function InstallHint() {
  const install = useInstallPrompt()
  if (isStandalone()) return null
  return (
    <details className="disclosure">
      <summary>加入手機主畫面，下次一點就開</summary>
      <div>
        {install ? <button type="button" className="button secondary" onClick={install}>加入主畫面</button> : (
          <ul>
            <li><strong>iPhone：</strong>以 Safari 開啟，點「分享」，再選「加入主畫面」。</li>
            <li><strong>Android：</strong>以 Chrome 開啟，點右上角選單，再選「加到主畫面」或「安裝應用程式」。</li>
          </ul>
        )}
        <p className="hint">從主畫面開啟時，可能需要重新選一次班級與姓名，旅程紀念也會重新累積。</p>
      </div>
    </details>
  )
}
