import { Check, Copy, Mail, Phone } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { formatPhone } from '../../domain/roster'
import { formatShortDate, toTimeString } from '../../domain/time'
import { useApp, useData } from '../../state/AppState'

export function ContactDialog({ row, onClose }: { row: AttendanceRow; onClose(): void }) {
  const { repository, run, notify } = useApp()
  const { settings, contactLogs } = useData()
  const { intern } = row
  const [message, setMessage] = useState(
    row.status === 'gps_issue'
      ? `${intern.name}你好，你今天 ${formatShortDate(row.date)} 簽到時定位異常，請回覆目前所在位置。${settings.schoolName}人事室`
      : `${intern.name}你好，系統還沒有收到你今天 ${formatShortDate(row.date)} 的簽到。到校後請儘快簽到；若無法到校，請回覆原因。${settings.schoolName}人事室`,
  )
  const logs = contactLogs.filter((l) => l.internId === intern.id && l.date === row.date)

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text)
      notify(`已複製${label}`)
    } catch {
      notify('瀏覽器不允許複製，請手動選取文字')
    }
  }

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
          <p className="contact-log">今日已聯繫：{logs.map((l) => toTimeString(new Date(l.at))).join('、')}</p>
        )}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onClose}>關閉</button>
        <button
          type="button" className="button primary"
          onClick={async () => { if (await run(() => repository.logContact(intern.id), `已標記聯繫${intern.name}`)) onClose() }}
        >
          <Check size={18} aria-hidden />標記為已聯繫
        </button>
      </footer>
    </Dialog>
  )
}
