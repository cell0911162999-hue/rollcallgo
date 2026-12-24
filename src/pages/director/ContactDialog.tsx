import { Check, Copy, Mail, Phone } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { MAX_REASON, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { CONTACT_LABEL } from '../../domain/briefing'
import { formatPhone } from '../../domain/roster'
import { formatShortDate, toTimeString } from '../../domain/time'
import type { ContactResult } from '../../domain/types'
import { useCopy } from '../../services/clipboard'
import { useApp, useData } from '../../state/AppState'

export function ContactDialog({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { api, run } = useApp()
  const copy = useCopy()
  const [result, setResult] = useState<ContactResult>('waiting')
  const [note, setNote] = useState('')
  const { settings, contactLogs } = useData()
  const { intern } = row
  const [message, setMessage] = useState(
    row.status === 'gps_issue'
      ? `${intern.name}你好，你今天 ${formatShortDate(row.date)} 簽到時定位異常，請回覆目前所在位置。${settings.schoolName}人事室`
      : `${intern.name}你好，系統還沒有收到你今天 ${formatShortDate(row.date)} 的簽到。到校後請儘快簽到；若無法到校，請回覆原因。${settings.schoolName}人事室`,
  )
  const logs = contactLogs.filter((l) => l.internId === intern.id && l.date === row.date)

  return (
    <Dialog title={`聯繫 ${intern.name}`} onClose={onClose}>
      <div className="dialog-body">
        <p>{intern.className} 班，今日{STATUS_LABEL[row.status]}</p>
        <dl className="contact-lines">
          <div>
            <dt><Phone size={18} aria-hidden />手機</dt>
            <dd>{formatPhone(intern.phone)}</dd>
            {intern.phone && (
              <button type="button" className="button secondary" onClick={() => copy(intern.phone!, '手機號碼')} aria-label="複製手機號碼">
                <Copy size={16} aria-hidden />複製
              </button>
            )}
          </div>
          <div>
            <dt><Mail size={18} aria-hidden />Email</dt>
            <dd>{intern.email || '未提供'}</dd>
            {intern.email && (
              <button type="button" className="button secondary" onClick={() => copy(intern.email!, ' Email')} aria-label="複製 Email">
                <Copy size={16} aria-hidden />複製
              </button>
            )}
          </div>
        </dl>
        <label className="field">
          <span>提醒訊息</span>
          <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button type="button" className="button secondary" onClick={() => copy(message, '提醒訊息')}>
          <Copy size={16} aria-hidden />複製訊息
        </button>
        <p className="hint">聯絡資料為虛構，原型不會撥號或寄信。</p>
        {logs.length > 0 && (
          <div>
            <h3 className="log-title">今日聯繫紀錄</h3>
            <ul className="contact-log">
              {logs.map((l) => <li key={l.at}><time>{toTimeString(new Date(l.at))}</time> {CONTACT_LABEL[l.result]}{l.note && `：${l.note}`}</li>)}
            </ul>
          </div>
        )}
        <fieldset className="segmented contact-result">
          <legend>聯繫結果</legend>
          {(Object.entries(CONTACT_LABEL) as [ContactResult, string][]).map(([key, label]) => (
            <label key={key}><input type="radio" name="result" checked={result === key} onChange={() => setResult(key)} /><span>{label}</span></label>
          ))}
        </fieldset>
        <label className="field">
          <span>備註<em>選填</em></span>
          <input value={note} maxLength={MAX_REASON} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>關閉</button>
        <button
          type="button" className="button primary"
          onClick={async () => { if (await run(() => api.logContact(intern.id, result, note), `已記錄聯繫${intern.name}`)) onClose() }}
        >
          <Check size={18} aria-hidden />儲存聯繫紀錄
        </button>
      </footer>
    </Dialog>
  )
}
