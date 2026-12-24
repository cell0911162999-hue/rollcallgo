import { beforeEach, expect, it } from 'vitest'
import { DEMO_DATE } from '../data/mock'
import { taipeiDate } from '../domain/time'
import type { DirectorApi, Server } from './api'
import { scenarioReport, type LocationScenario } from './location'
import { createMockServer } from './mockServer'

const report = (key: LocationScenario) => scenarioReport(key, { latitude: 0, longitude: 0 })
let seq = 0
const missingId = 'mock-t101-2'
let now = new Date()
let clock = 0
let server: Server
/** 未指定 requestId 時，每次視為新的簽到 */
const checkIn = async (internId: string, key: LocationScenario = 'in_range', acceptReview = false, requestId = `r${++seq}`) => {
  const result = await server.public.checkIn({ internId, requestId, location: report(key), acceptReview })
  return result.kind === 'recorded' ? result.receipt : result
}
let api: DirectorApi
beforeEach(async () => {
  now = taipeiDate(DEMO_DATE, '08:20')
  clock = 0
  server = createMockServer(() => now, () => clock)
  const { account, password } = await server.demo.issueCredentials()
  api = server.director(await server.signIn(account, password))
})

it('公開端只提供班級、姓名與識別碼', async () => {
  expect(await server.public.listClasses()).toEqual(['101', '102', '201', '202'])
  const list = await server.public.listInterns('101')
  expect(list.map((i) => i.label).sort()).toEqual(['林予安', '陳柏睿'].sort())
  expect(Object.keys(list[0]!).sort()).toEqual(['id', 'label'])
  expect(Object.keys(await server.public.getInfo()).sort()).toEqual(['closesAt', 'days', 'isInternshipDay', 'onTimeUntil', 'opensAt', 'schoolName'])
})
it('未同意公開或已停止點名者不出現，也不能從公開端簽到', async () => {
  const intern = (await api.load()).interns.find((i) => i.id === missingId)!
  await api.saveIntern({ ...intern, publicConsent: false }, missingId)
  await api.setInternActive('mock-t101-1', false)
  expect(await server.public.listInterns('101')).toEqual([])
  expect(await server.public.listClasses()).not.toContain('101')
  await expect(checkIn(missingId)).rejects.toThrow('找不到')
})
it('同班同名時附上編號', async () => {
  await api.saveIntern({ code: 'T101-9', name: '陳柏睿', className: '101', publicConsent: true })
  expect((await server.public.listInterns('101')).map((i) => i.label)).toContain('陳柏睿（T101-9）')
})
it('簽到由後端決定時間與狀態，每日一筆', async () => {
  expect(await checkIn(missingId)).toEqual({ status: 'late', checkedInAt: now.toISOString(), code: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/) })
  await expect(checkIn(missingId)).rejects.toThrow('已有出勤紀錄')
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('重複簽到的訊息不透露對方是請假或已簽到', async () => {
  const messages = await Promise.all(['mock-t202-1', 'mock-t101-1'].map((id) =>
    checkIn(id).catch((e: Error) => e.message)))
  expect(messages[0]).toBe(messages[1])
  expect(messages[0]).not.toMatch(/請假/)
})
it.each(['out_of_range', 'boundary', 'low_accuracy', 'denied', 'timeout'] as const)('定位 %s 先詢問，同意後才記為待確認', async (key) => {
  const before = (await api.load()).records.length
  expect(await checkIn(missingId, key)).toEqual({ kind: 'needs_review', verdict: key })
  expect((await api.load()).records).toHaveLength(before)
  expect(await checkIn(missingId, key, true)).toMatchObject({ status: 'gps_issue' })
  const record = (await api.load()).records.at(-1)!
  expect(record.verdict).toBe(key)
  expect(JSON.stringify(record)).not.toMatch(/latitude|longitude/)
})
it('定位異常可在校內重新簽到一次，以新時間判定並留下異動紀錄', async () => {
  now = taipeiDate(DEMO_DATE, '07:45')
  await checkIn(missingId, 'out_of_range', true)
  await expect(checkIn(missingId, 'denied', true)).rejects.toThrow('已有出勤紀錄')
  now = taipeiDate(DEMO_DATE, '07:55')
  expect(await checkIn(missingId)).toEqual({ status: 'late', checkedInAt: now.toISOString(), code: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/) })
  await expect(checkIn(missingId)).rejects.toThrow('已有出勤紀錄')
  const { records, audit } = await api.load()
  expect(records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
  expect(audit[0]).toMatchObject({ summary: '陳柏睿 重新簽到，定位異常改為遲到', reason: expect.stringContaining('07:45') })
})
it('時段外、非實習日與不合理座標拒絕', async () => {
  await expect(server.public.checkIn({
    internId: missingId, requestId: 'x', acceptReview: true, location: { kind: 'position', latitude: NaN, longitude: 0, accuracyM: 1 },
  })).rejects.toThrow('格式')
  now = taipeiDate(DEMO_DATE, '09:00')
  await expect(checkIn(missingId)).rejects.toThrow('截止')
  now = taipeiDate('2027-03-27', '07:30')
  await expect(checkIn(missingId)).rejects.toThrow('不是實習日')
})
it('簽到請求過於頻繁時暫停', async () => {
  for (let i = 0; i < 10; i++) await checkIn('x').catch(() => {})
  await expect(checkIn(missingId)).rejects.toThrow('太頻繁')
  clock += 61_000
  await checkIn(missingId)
})
it('主任端須登入，登出後權杖立即失效', async () => {
  await expect(server.director('').load()).rejects.toThrow('重新登入')
  const { account, password } = await server.demo.issueCredentials()
  await expect(api.load()).rejects.toThrow('重新登入')
  const token = await server.signIn(account, password)
  await server.director(token).load()
  await server.signOut(token)
  await expect(server.director(token).load()).rejects.toThrow('重新登入')
})
it('密碼錯誤 5 次後鎖定，期滿解除', async () => {
  const { account, password } = await server.demo.issueCredentials()
  for (let i = 0; i < 5; i++) await expect(server.signIn(account, 'x')).rejects.toThrow('不正確')
  await expect(server.signIn(account, password)).rejects.toThrow('15 分鐘')
  clock += 15 * 60_000 + 1
  await server.signIn(account, password)
})
it('補登與調整須填原因，保留簽到時間並留下異動紀錄', async () => {
  const gpsId = 'mock-t201-1'
  await expect(api.setAttendance(gpsId, DEMO_DATE, 'present', ' ')).rejects.toThrow('原因')
  await api.setAttendance(gpsId, DEMO_DATE, 'present', '現場確認')
  await api.setAttendance(missingId, DEMO_DATE, 'present', '手機沒電')
  const { records, audit } = await api.load()
  expect(records.find((r) => r.internId === gpsId && r.date === DEMO_DATE)).toMatchObject({ status: 'present', checkInAt: expect.any(String), gps: { distanceM: 860 } })
  expect(records.find((r) => r.internId === missingId && r.date === DEMO_DATE)?.checkInAt).toBeUndefined()
  expect(audit[0]).toMatchObject({ reason: '手機沒電', summary: expect.stringContaining('未簽到改為準時') })
})
it('未來日期只能登記請假', async () => {
  await expect(api.setAttendance(missingId, '2027-03-25', 'present', 'x')).rejects.toThrow('只能登記請假')
  await api.setAttendance(missingId, '2027-03-25', 'leave', '事假')
})
it('匯入更新時，檔案沒有的欄位保留原值；新增者預設不公開', async () => {
  await api.importInterns([{ code: 'T102-2', name: '吳承翰', className: '201' }, { code: 'T301-1', name: '新人', className: '301' }])
  const { interns } = await api.load()
  expect(interns.find((i) => i.code === 'T102-2')).toMatchObject({ className: '201', email: 't102-2@example.com', publicConsent: true })
  expect(interns.find((i) => i.code === 'T301-1')).toMatchObject({ publicConsent: false })
})
it('回應遺失後以同一請求重送，取得原憑證且只有一筆', async () => {
  server.demo.network = 'drop_response'
  await expect(checkIn(missingId, 'in_range', false, 'same')).rejects.toThrow('沒有收到')
  server.demo.network = 'ok'
  const at = now.toISOString()
  now = taipeiDate(DEMO_DATE, '08:50') // 已過截止時間仍應回傳原結果
  expect(await checkIn(missingId, 'in_range', false, 'same')).toMatchObject({ status: 'late', checkedInAt: at })
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('結案規則與結案後修正會重新開啟', async () => {
  await expect(api.closeDay('x', true)).rejects.toThrow('停止簽到後')
  now = taipeiDate(DEMO_DATE, '08:45')
  await expect(api.closeDay('x', false)).rejects.toThrow('請先確認')
  await expect(api.closeDay('', true)).rejects.toThrow('備註')
  await api.closeDay('已通知導師', true)
  expect((await api.load()).closures[0]).toMatchObject({ date: DEMO_DATE, unresolved: 2 })
  await api.setAttendance(missingId, DEMO_DATE, 'leave', '補登')
  const { closures, audit } = await api.load()
  expect(closures).toEqual([])
  expect(audit.map((a) => a.summary).join()).toContain('重新開啟')
})
it('座標變更後，先前的實地確認失效', async () => {
  const { settings } = await api.load()
  await api.saveSettings({ ...settings, locationConfirmed: true })
  expect((await api.load()).settings.locationConfirmed).toBe(true)
  await api.saveSettings({ ...settings, locationConfirmed: true, radiusM: 200 })
  expect((await api.load()).settings.locationConfirmed).toBe(false)
})
