import { createClient, type PostgrestError, type RealtimeChannel } from '@supabase/supabase-js'
import { supabaseConfig } from '../config/env'
import type { AppMode, AttendanceRecord, Pulse } from '../domain/types'
import { DeviceRevokedError, NetworkError, SessionError, type DirectorApi, type DirectorBackend, type RealtimeListener } from './api'
import { toAuditEntry, type AuditRow, type DirectorRow } from './auditText'
import { clock } from './clock'
import { directorDevice } from './deviceStorage'
import { call } from './supabasePublic'

const PAGE = 1000
/** 即時通知萬一漏失時的保險 */
const REFRESH_MS = 60_000
const TABLES = ['attendance_records', 'day_closures', 'interns', 'settings'] as const
const NOT_DIRECTOR = '登入已失效，請重新輸入 6 碼'

interface Failure { code?: string; message: string }

/** 資料庫主動回報的訊息（P0001）可直接顯示，其他一律改為通用說明 */
function toError(error: Failure | PostgrestError, status: number): Error {
  if (error.code === 'P0001') return new Error(error.message)
  if (status === 401 || error.code === '42501' || error.code?.startsWith('PGRST3')) return new SessionError(NOT_DIRECTOR)
  if (status === 0) return new NetworkError()
  return new Error('操作沒有完成，請再試一次')
}

export function createDirectorBackend(): DirectorBackend {
  // 權杖只放在記憶體，關閉或重新整理頁面即登出，共用電腦也不會留下登入狀態
  const client = createClient(supabaseConfig.url, supabaseConfig.key, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
  })

  async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const { data, error, status } = await client.rpc(name, args)
    if (error) throw toError(error, status)
    return data
  }

  /** 單次查詢最多回傳 1000 筆，須分頁取完，人數與報表才不會少算 */
  async function all<T>(table: string, order: string, ascending = true): Promise<T[]> {
    const rows: T[] = []
    for (;;) {
      const { data, error, status } = await client.from(table).select('*').order(order, { ascending }).range(rows.length, rows.length + PAGE - 1)
      if (error) throw toError(error, status)
      rows.push(...data as T[])
      if (data.length < PAGE) return rows
    }
  }

  interface SettingsRow {
    school_name: string; start_date: string; end_date: string; holidays: string[]; makeup_days: string[]
    roster_public: boolean; archived_at: string | null
  }
  interface InternRow { id: string; name: string; class_name: string; active_from: string; inactive_since: string | null }
  interface RecordRow {
    id: string; intern_id: string; date: string; status: AttendanceRecord['status']; check_in_at: string | null
    source: AttendanceRecord['source']; created_at: string; updated_at: string
  }
  interface ClosureRow { date: string; closed_at: string; unresolved: number }

  const api: DirectorApi = {
    async load() {
      const [environment, settings, interns, records, closures, audit, now, pulse, directors] = await Promise.all([
        all<{ name: AppMode }>('app_environment', 'name'), all<SettingsRow>('settings', 'singleton'),
        all<InternRow>('interns', 'id'), all<RecordRow>('attendance_records', 'id'),
        all<ClosureRow>('day_closures', 'date'), all<AuditRow>('audit_log', 'id', false), rpc('server_now'), rpc('day_pulse'),
        rpc('list_directors') as Promise<DirectorRow[]>,
      ])
      const s = settings[0]
      // 權限被收回時 RLS 只會回傳空資料，不能當成「名冊是空的」
      if (!s || !environment[0]) throw new SessionError(NOT_DIRECTOR)
      clock.sync(now as string)
      return {
        environment: environment[0].name,
        settings: {
          schoolName: s.school_name, startDate: s.start_date, endDate: s.end_date, holidays: s.holidays, makeupDays: s.makeup_days,
        },
        retention: { rosterPublic: s.roster_public, archivedAt: s.archived_at ?? undefined },
        interns: interns.map((i) => ({
          id: i.id, name: i.name, className: i.class_name, activeFrom: i.active_from, inactiveSince: i.inactive_since ?? undefined,
        })).sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name, 'zh-TW')),
        records: records.map((r) => ({
          id: r.id, internId: r.intern_id, date: r.date, status: r.status, checkInAt: r.check_in_at ?? undefined,
          source: r.source, createdAt: r.created_at, updatedAt: r.updated_at,
        })),
        closures: closures.map((c) => ({ date: c.date, closedAt: c.closed_at, unresolved: c.unresolved })),
        audit: audit.map((row) => toAuditEntry(row, directors)),
        directors: directors.map(({ id, title, devices, self }) => ({ id, title, devices, self })),
        pulse: pulse as Pulse,
      }
    },
    async setAttendance(internId, date, status, reason) {
      await rpc('set_attendance', { p_intern_id: internId, p_date: date, p_status: status === 'missing' ? null : status, p_reason: reason })
    },
    async saveIntern({ className, name }, id) {
      await rpc('save_intern', { p_class_name: className, p_name: name, p_id: id ?? null })
    },
    importInterns: async (drafts) =>
      await rpc('import_interns', { p_rows: drafts.map((d) => ({ class_name: d.className, name: d.name })) }) as number,
    async removeMessage(id) { await rpc('remove_message', { p_id: id }) },
    async setInternActive(id, active) { await rpc('set_intern_active', { p_id: id, p_active: active }) },
    async saveSettings(s) {
      await rpc('save_settings', {
        p_school_name: s.schoolName, p_start_date: s.startDate, p_end_date: s.endDate, p_holidays: s.holidays, p_makeup_days: s.makeupDays,
      })
    },
    async closeDay(acknowledge) { await rpc('close_day', { p_acknowledge: acknowledge }) },
    async setRosterPublic(value) { await rpc('set_roster_public', { p_value: value }) },
    async setArchived(value) { await rpc('set_archived', { p_value: value }) },
    issueActivation: async (id) => await rpc('issue_activation', { p_director_id: id }) as string,
    async renameDirector(id, title) { await rpc('rename_director', { p_director_id: id, p_title: title }) },
    async revokeDevices(id) { await rpc('revoke_devices', { p_director_id: id }) },
    async deleteInternshipData(backup, confirmation) {
      await rpc('delete_internship_data', { p_backup_confirmed: backup, p_confirmation: confirmation })
    },
  }

  // 即時通知 -----------------------------------------------------------------
  // 只用來得知「有變更」，內容一律重新以主任權限讀取。
  let listener: RealtimeListener | null = null
  let channel: RealtimeChannel | null = null
  let pending: ReturnType<typeof setTimeout> | undefined
  const changed = () => {
    // 全班同時簽到時合併為一次讀取
    pending ??= setTimeout(() => { pending = undefined; listener?.onChange() }, 300)
  }

  async function connect(onReady?: () => void) {
    const previous = channel
    channel = null
    if (previous) await client.removeChannel(previous)
    const next = client.channel('director')
    channel = next
    for (const table of TABLES) next.on('postgres_changes', { event: '*', schema: 'public', table }, changed)
    // 頻道顯示已訂閱時，資料庫的變更通知可能還沒就緒（尤其是閒置後第一次連線）。
    // 以資料庫端回報為準，並補讀一次，才不會漏掉中間的簽到
    next.on('system', {}, (message: { extension?: string; status?: string }) => {
      if (channel !== next || message.extension !== 'postgres_changes') return
      const ready = message.status === 'ok'
      listener?.onStatus(ready)
      if (!ready) return
      onReady?.()
      changed()
    })
    next.subscribe((status) => {
      if (channel === next && status !== 'SUBSCRIBED') listener?.onStatus(false)
    })
  }
  let pendingToken: string | undefined
  /** 以一次性憑證換取登入狀態 */
  async function start(tokenHash: string) {
    const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
    if (error) throw error.status && error.status < 500 ? new Error('登入沒有完成，請再試一次') : new NetworkError()
    return 'supabase'
  }
  /** 手機切到背景時系統可能中止連線，回到前景即重新讀取 */
  const onVisible = () => { if (document.visibilityState === 'visible') changed() }

  return {
    api,
    async activate(code, pin) {
      // 沒收到回應時沿用同一憑證重送，後端會回傳原結果
      pendingToken ??= Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
      const result = await call<{ token_hash: string }>('director_activate', { code, pin, token: pendingToken })
      directorDevice.save(pendingToken)
      const session = await start(result.token_hash)
      pendingToken = undefined
      return session
    },
    async signIn(pin) {
      const token = directorDevice.read()
      if (!token) throw new DeviceRevokedError()
      const result = await call<{ token_hash?: string; revoked?: boolean; remaining?: number }>('director_sign_in', { token, pin })
      if (result.revoked) {
        directorDevice.clear()
        throw new DeviceRevokedError()
      }
      if (!result.token_hash) throw new Error(`6 碼不正確，還可以試 ${result.remaining} 次`)
      return start(result.token_hash)
    },
    async signOut() {
      listener = null
      channel = null
      await client.removeAllChannels()
      await client.auth.signOut({ scope: 'local' })
    },
    realtime: {
      subscribe(next) {
        listener = next
        void connect()
        document.addEventListener('visibilitychange', onVisible)
        const timer = setInterval(onVisible, REFRESH_MS)
        return () => {
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVisible)
          if (listener !== next) return
          listener = null
          const current = channel
          channel = null
          if (current) void client.removeChannel(current)
        }
      },
      async reconnect() {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new NetworkError()), 10_000)
          void connect(() => { clearTimeout(timer); resolve() })
        })
      },
    },
  }
}
