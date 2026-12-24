import { beforeEach, expect, it } from 'vitest'
import { DEMO_DATE } from '../data/mock'
import { taipeiDate } from '../domain/time'
import type { DirectorApi, Server } from './api'
import { createMockServer } from './mockServer'

let seq = 0
const missingId = 'mock-t101-2'
let now = new Date()
let clock = 0
let server: Server
/** 未指定 requestId 時，每次視為新的簽到 */
const checkIn = (internId: string, requestId = `r${++seq}`) => server.public.checkIn({ internId, requestId })
let api: DirectorApi
beforeEach(async () => {
  now = taipeiDate(DEMO_DATE, '07:10')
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
  expect(Object.keys(await server.public.getInfo()).sort()).toEqual(['closesAt', 'days', 'isInternshipDay', 'opensAt', 'schoolName'])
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
it('簽到由後端決定時間，每日一筆', async () => {
  expect(await checkIn(missingId)).toEqual({ checkedInAt: now.toISOString(), code: expect.stringMatching(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/) })
  await expect(checkIn(missingId)).rejects.toThrow('已有出勤紀錄')
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('重複簽到的訊息不透露對方是請假或已簽到', async () => {
  const messages = await Promise.all(['mock-t202-1', 'mock-t101-1'].map((id) =>
    checkIn(id).catch((e: Error) => e.message)))
  expect(messages[0]).toBe(messages[1])
  expect(messages[0]).not.toMatch(/請假/)
})
it('時段外與非實習日拒絕', async () => {
  now = taipeiDate(DEMO_DATE, '06:29')
  await expect(checkIn(missingId)).rejects.toThrow('06:30 才開放')
  now = taipeiDate(DEMO_DATE, '07:31')
  await expect(checkIn(missingId)).rejects.toThrow('截止')
  now = taipeiDate('2027-03-27', '07:10')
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
  const signedId = 'mock-t101-1'
  await expect(api.setAttendance(signedId, DEMO_DATE, 'leave', ' ')).rejects.toThrow('原因')
  await api.setAttendance(signedId, DEMO_DATE, 'leave', '身體不適返家')
  await api.setAttendance(missingId, DEMO_DATE, 'absent', '確認未到校')
  const { records, audit } = await api.load()
  expect(records.find((r) => r.internId === signedId && r.date === DEMO_DATE)).toMatchObject({ status: 'leave', checkInAt: expect.any(String) })
  expect(records.find((r) => r.internId === missingId && r.date === DEMO_DATE)?.checkInAt).toBeUndefined()
  expect(audit[0]).toMatchObject({ reason: '確認未到校', summary: expect.stringContaining('未簽到改為缺席') })
})
it('行政備註可更新與清除，不改變出勤狀態', async () => {
  await api.saveNote(missingId, DEMO_DATE, ' 上午晚到 ')
  await api.saveNote(missingId, DEMO_DATE, '改約十點')
  expect((await api.load()).notes).toEqual([{ internId: missingId, date: DEMO_DATE, text: '改約十點' }])
  await api.saveNote(missingId, DEMO_DATE, '')
  expect((await api.load()).notes).toEqual([])
  expect((await api.load()).records.some((r) => r.internId === missingId && r.date === DEMO_DATE)).toBe(false)
})
it('其他裝置簽到時通知主任端；連線中斷期間不通知', async () => {
  const seen: string[] = []
  const stop = server.realtime.subscribe({ onChange: () => seen.push('change'), onStatus: (ok) => seen.push(ok ? 'on' : 'off') })
  expect(await server.demo.remoteCheckIn()).toBe('陳柏睿')
  server.demo.dropRealtime()
  await server.demo.remoteCheckIn()
  await server.realtime.reconnect()
  stop()
  await server.demo.remoteCheckIn()
  expect(seen).toEqual(['on', 'change', 'off', 'on'])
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
  await expect(checkIn(missingId, 'same')).rejects.toThrow('沒有收到')
  server.demo.network = 'ok'
  const at = now.toISOString()
  now = taipeiDate(DEMO_DATE, '07:50') // 已過截止時間仍應回傳原結果
  expect(await checkIn(missingId, 'same')).toMatchObject({ checkedInAt: at })
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('結案規則與結案後修正會重新開啟', async () => {
  await expect(api.closeDay('x', true)).rejects.toThrow('截止後')
  now = taipeiDate(DEMO_DATE, '07:45')
  await expect(api.closeDay('x', false)).rejects.toThrow('請先確認')
  await expect(api.closeDay('', true)).rejects.toThrow('備註')
  await api.closeDay('已通知導師', true)
  expect((await api.load()).closures[0]).toMatchObject({ date: DEMO_DATE, unresolved: 3 })
  await api.setAttendance(missingId, DEMO_DATE, 'leave', '補登')
  const { closures, audit } = await api.load()
  expect(closures).toEqual([])
  expect(audit.map((a) => a.summary).join()).toContain('重新開啟')
})
