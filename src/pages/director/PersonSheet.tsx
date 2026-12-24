import { Check, ChevronLeft, Copy, Mail, MessageCircle, Phone, RotateCcw, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { STATUS_ICON, StatusBadge } from '../../components/StatusBadge'
import { StatusReasonForm } from '../../components/StatusReasonForm'
import { MAX_REASON, STATUS_LABEL, type AttendanceRow } from '../../domain/attendance'
import { CONTACT_LABEL } from '../../domain/briefing'
import { formatPhone } from '../../domain/roster'
import { formatShortDate, toDateString, toTimeString } from '../../domain/time'
import type { AttendanceStatus, ContactResult } from '../../domain/types'
import { useCopy } from '../../services/clipboard'
import { useApp, useData, useNow } from '../../state/AppState'

type View = 'main' | 'contact' | AttendanceStatus

const ACTIONS: { status: AttendanceStatus; label: string; icon: LucideIcon }[] = [
  { status: 'present', label: '人工補登', icon: STATUS_ICON.present },
  { status: 'leave', label: '登記請假', icon: STATUS_ICON.leave },
  { status: 'absent', label: '確認缺席', icon: STATUS_ICON.absent },
  { status: 'missing', label: '改回未簽到', icon: RotateCcw },
]

/** 單一實習生的行政操作。row 由父層以最新資料傳入 */
export function PersonSheet({ row, initialView = 'main', onClose }: { row: AttendanceRow; initialView?: 'main' | 'contact'; onClose(): void }) {
  const { api, run } = useApp()
  const { notes } = useData()
  const today = toDateString(useNow())
  const { intern, date, record, status } = row
  const saved = notes.find((n) => n.internId === intern.id && n.date === date)?.text ?? ''
  const [note, setNote] = useState(saved)
  const [view, setView] = useState<View>(initialView)
  const [changed, setChanged] = useState(false)
  const openedStatus = useRef(status)

  // 操作途中對方剛好完成簽到：退回主畫面，避免主任依舊狀態覆寫
  useEffect(() => {
    if (openedStatus.current === status) return
    openedStatus.current = status
    setChanged(true)
    setView((v) => (v === 'contact' ? v : 'main'))
  }, [status])

  const action = ACTIONS.find((a) => a.status === view)
  const title = view === 'contact' ? `聯繫 ${intern.name}` : action ? `${intern.name}：${action.label}` : intern.name

  return (
    <Dialog title={title} onClose={onClose} dismissable={view === 'main' && note === saved}>
      <div className="sheet-current">
        <span>{intern.className} 班</span>
        <span>{formatShortDate(date)}</span>
        <StatusBadge status={status} />
        <span>{record?.checkInAt ? `${toTimeString(new Date(record.checkInAt))} 簽到` : status === 'present' ? '人工補登，無簽到時間' : '無簽到時間'}</span>
      </div>
      {changed && <p className="sheet-notice" role="status">狀態剛更新為「{STATUS_LABEL[status]}」，請確認後再操作。</p>}

      {view === 'contact' ? <ContactView row={row} onBack={() => setView('main')} onDone={onClose} /> : action ? (
        <StatusReasonForm
          key={action.status} status={action.status} submitLabel={`確認${action.label.replace('確認', '')}`} onBack={() => setView('main')}
          hint={record?.checkInAt
            ? action.status === 'missing' ? '會移除這筆簽到紀錄，異動紀錄仍會保留。' : '原簽到時間會保留，並列入異動紀錄。'
            : '不會產生簽到時間，並列入異動紀錄。已結案的日期會重新開啟。'}
          onSubmit={async (reason) => {
            openedStatus.current = action.status
            const ok = await run(() => api.setAttendance(intern.id, date, action.status, reason), `已將${intern.name}改為${STATUS_LABEL[action.status]}`)
            if (ok) onClose()
            else openedStatus.current = status
            return ok
          }}
        />
      ) : (
        <div className="dialog-body">
          {date === today && (
            <button type="button" className="button contact large" onClick={() => setView('contact')}><MessageCircle size={18} aria-hidden />快速聯繫</button>
          )}
          <div className="sheet-actions" role="group" aria-label="出勤登記">
            {ACTIONS.filter((a) => a.status !== status).map(({ status: s, label, icon: Icon }) => (
              <button key={s} type="button" className={`status-${s}`} onClick={() => { setChanged(false); setView(s) }}><Icon size={20} aria-hidden />{label}</button>
            ))}
          </div>
          {record?.note && <p className="sheet-line"><strong>登記原因</strong>{record.note}</p>}
          {record?.receiptCode && <p className="sheet-line"><strong>憑證編號</strong>{record.receiptCode}</p>}
          <label className="field">
            <span>行政備註<em>只有主任看得到</em></span>
            <textarea rows={2} maxLength={MAX_REASON} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            type="button" className="button secondary" disabled={note.trim() === saved}
            onClick={async () => { if (await run(() => api.saveNote(intern.id, date, note), note.trim() ? '已儲存備註' : '已清除備註')) setNote(note.trim()) }}
          ><Check size={17} aria-hidden />儲存備註</button>
        </div>
      )}
    </Dialog>
  )
}

function ContactView({ row, onBack, onDone }: { row: AttendanceRow; onBack(): void; onDone(): void }) {
  const { api, run } = useApp()
  const { settings, contactLogs } = useData()
  const copy = useCopy()
  const { intern } = row
  const [result, setResult] = useState<ContactResult>('waiting')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState(
    `${intern.name}你好，系統還沒有收到你今天 ${formatShortDate(row.date)} 的簽到。若已到校，請與人事室確認；若無法到校，請回覆原因。${settings.schoolName}人事室`,
  )
  const logs = contactLogs.filter((l) => l.internId === intern.id && l.date === row.date)
  return (
    <>
      <div className="dialog-body">
        <dl className="contact-lines">
          <div>
            <dt><Phone size={18} aria-hidden />手機</dt>
            <dd>{formatPhone(intern.phone)}</dd>
            {intern.phone && <button type="button" className="button secondary" onClick={() => copy(intern.phone!, '手機號碼')} aria-label="複製手機號碼"><Copy size={16} aria-hidden />複製</button>}
          </div>
          <div>
            <dt><Mail size={18} aria-hidden />Email</dt>
            <dd>{intern.email || '未提供'}</dd>
            {intern.email && <button type="button" className="button secondary" onClick={() => copy(intern.email!, ' Email')} aria-label="複製 Email"><Copy size={16} aria-hidden />複製</button>}
          </div>
        </dl>
        <p className="hint">聯絡資料為虛構，原型不提供直接撥號或寄信。</p>
        <label className="field">
          <span>提醒訊息</span>
          <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <button type="button" className="button secondary" onClick={() => copy(message, '提醒訊息')}><Copy size={16} aria-hidden />複製訊息</button>
        {logs.length > 0 && (
          <div>
            <h3 className="log-title">今日聯繫紀錄</h3>
            <ul className="contact-log">
              {logs.map((l, i) => <li key={i}><time>{toTimeString(new Date(l.at))}</time> {CONTACT_LABEL[l.result]}{l.note && `：${l.note}`}</li>)}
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
          <span>聯繫備註<em>選填</em></span>
          <input value={note} maxLength={MAX_REASON} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" onClick={onBack}><ChevronLeft size={18} aria-hidden />返回</button>
        <button
          type="button" className="button primary"
          onClick={async () => { if (await run(() => api.logContact(intern.id, result, note), `已記錄聯繫${intern.name}`)) onDone() }}
        ><Check size={18} aria-hidden />儲存聯繫紀錄</button>
      </footer>
    </>
  )
}
