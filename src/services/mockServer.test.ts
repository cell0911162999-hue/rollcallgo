import { beforeEach, expect, it } from 'vitest'
import { DEMO_DATE } from '../data/mock'
import { taipeiDate } from '../domain/time'
import type { DirectorApi, Server } from './api'
import { LOCATION_SCENARIOS } from './location'
import { createMockServer } from './mockServer'

const good = LOCATION_SCENARIOS.in_range.location
const missingId = 'mock-t101-2'
let now = new Date()
let clock = 0
let server: Server
let api: DirectorApi
beforeEach(async () => {
  now = taipeiDate(DEMO_DATE, '08:20')
  clock = 0
  server = createMockServer(() => now, () => clock)
  const { account, password } = await server.issueDemoCredentials()
  api = server.director(await server.signIn(account, password))
})

it('公開端只提供班級、姓名與識別碼', async () => {
  expect(await server.public.listClasses()).toEqual(['101', '102', '201', '202'])
  const list = await server.public.listInterns('101')
  expect(list.map((i) => i.label).sort()).toEqual(['林予安', '陳柏睿'].sort())
  expect(Object.keys(list[0]!).sort()).toEqual(['id', 'label'])
  expect(Object.keys(await server.public.getInfo()).sort()).toEqual(['closesAt', 'isInternshipDay', 'onTimeUntil', 'opensAt', 'schoolName'])
})
it('未同意公開或已停止點名者不出現，也不能從公開端簽到', async () => {
  const intern = (await api.load()).interns.find((i) => i.id === missingId)!
  await api.saveIntern({ ...intern, publicConsent: false }, missingId)
  await api.setInternActive('mock-t101-1', false)
  expect(await server.public.listInterns('101')).toEqual([])
  expect(await server.public.listClasses()).not.toContain('101')
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('找不到')
})
it('同班同名時附上編號', async () => {
  await api.saveIntern({ code: 'T101-9', name: '陳柏睿', className: '101', publicConsent: true })
  expect((await server.public.listInterns('101')).map((i) => i.label)).toContain('陳柏睿（T101-9）')
})
it('簽到由後端決定時間與狀態，每日一筆', async () => {
  expect(await server.public.checkIn(missingId, good)).toEqual({ status: 'late', checkedInAt: now.toISOString() })
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('已有出勤紀錄')
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('重複簽到的訊息不透露對方是請假或已簽到', async () => {
  const messages = await Promise.all(['mock-t202-1', 'mock-t101-1'].map((id) =>
    server.public.checkIn(id, good).catch((e: Error) => e.message)))
  expect(messages[0]).toBe(messages[1])
  expect(messages[0]).not.toMatch(/請假/)
})
it.each(['out_of_range', 'low_accuracy', 'denied'] as const)('定位 %s 記為定位異常，原因只給主任', async (key) => {
  expect(await server.public.checkIn(missingId, LOCATION_SCENARIOS[key].location)).toEqual({ status: 'gps_issue', checkedInAt: now.toISOString() })
  expect((await api.load()).records.at(-1)!.note).toBeTruthy()
})
it('定位異常可在校內重新簽到一次，以新時間判定並留下異動紀錄', async () => {
  now = taipeiDate(DEMO_DATE, '07:45')
  const far = LOCATION_SCENARIOS.out_of_range.location
  await server.public.checkIn(missingId, far)
  await expect(server.public.checkIn(missingId, null)).rejects.toThrow('已有出勤紀錄')
  now = taipeiDate(DEMO_DATE, '07:55')
  expect(await server.public.checkIn(missingId, good)).toEqual({ status: 'late', checkedInAt: now.toISOString() })
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('已有出勤紀錄')
  const { records, audit } = await api.load()
  expect(records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
  expect(audit[0]).toMatchObject({ summary: '陳柏睿 重新簽到，定位異常改為遲到', reason: expect.stringContaining('07:45') })
})
it('時段外、非實習日與不合理座標拒絕', async () => {
  await expect(server.public.checkIn(missingId, { latitude: NaN, longitude: 0, accuracyM: 1 })).rejects.toThrow('格式')
  now = taipeiDate(DEMO_DATE, '09:00')
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('截止')
  now = taipeiDate('2027-03-27', '07:30')
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('不是實習日')
})
it('簽到請求過於頻繁時暫停', async () => {
  for (let i = 0; i < 10; i++) await server.public.checkIn('x', good).catch(() => {})
  await expect(server.public.checkIn(missingId, good)).rejects.toThrow('太頻繁')
  clock += 61_000
  await server.public.checkIn(missingId, good)
})
it('主任端須登入，登出後權杖立即失效', async () => {
  await expect(server.director('').load()).rejects.toThrow('重新登入')
  const { account, password } = await server.issueDemoCredentials()
  await expect(api.load()).rejects.toThrow('重新登入')
  const token = await server.signIn(account, password)
  await server.director(token).load()
  await server.signOut(token)
  await expect(server.director(token).load()).rejects.toThrow('重新登入')
})
it('密碼錯誤 5 次後鎖定，期滿解除', async () => {
  const { account, password } = await server.issueDemoCredentials()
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
