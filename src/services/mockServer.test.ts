import { beforeEach, expect, it } from 'vitest'
import { DEMO_DATE } from '../data/mock'
import { taipeiDate } from '../domain/time'
import type { DirectorApi } from './api'
import { createMockServer } from './mockServer'

let seq = 0
const missingId = 'mock-2'
let now = new Date()
let clock = 0
let server: ReturnType<typeof createMockServer>
/** 未指定 requestId 時，每次視為新的簽到 */
const checkIn = (internId: string, requestId = `r${++seq}`) => server.public.checkIn({ internId, requestId })
let api: DirectorApi
beforeEach(async () => {
  now = taipeiDate(DEMO_DATE, '07:10')
  clock = 0
  server = createMockServer(() => now, () => clock)
  api = server.director(await server.signIn(server.demo.issuePassword()))
})

it('公開端只提供班級、姓名與識別碼', async () => {
  expect((await server.public.getInfo()).classes).toEqual(['101', '102', '201', '202'])
  const list = await server.public.listInterns('101')
  expect(list.map((i) => i.name).sort()).toEqual(['林予安', '陳柏睿'].sort())
  expect(Object.keys(list[0]!).sort()).toEqual(['id', 'name'])
  expect(Object.keys(await server.public.getInfo()).sort()).toEqual(['classes', 'days', 'environment', 'isInternshipDay', 'schoolName'])
})
it('已停用者或姓名選單停用時不出現，也不能從公開端簽到', async () => {
  await api.setInternActive(missingId, false)
  expect((await server.public.listInterns('101')).map((i) => i.name)).toEqual(['林予安'])
  await expect(checkIn(missingId)).rejects.toThrow('找不到')
  await api.setRosterPublic(false)
  expect((await server.public.getInfo()).classes).toEqual([])
  expect(await server.public.listInterns('101')).toEqual([])
  await expect(checkIn('mock-5')).rejects.toThrow('未開放')
})
it('同班同名須加註分辨', async () => {
  await expect(api.saveIntern({ name: '陳柏睿', className: '101' })).rejects.toThrow('同名')
  await api.saveIntern({ name: '陳柏睿', className: '301' })
})
it('簽到由後端決定時間，每日一筆', async () => {
  expect(await checkIn(missingId)).toEqual({ checkedInAt: now.toISOString() })
  await expect(checkIn(missingId)).rejects.toThrow('已有出勤紀錄')
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('重複簽到的訊息不透露對方是請假或已簽到', async () => {
  const messages = await Promise.all(['mock-7', 'mock-1'].map((id) =>
    checkIn(id).catch((e: Error) => e.message)))
  expect(messages[0]).toBe(messages[1])
  expect(messages[0]).not.toMatch(/請假/)
})
it('全天可簽到，非實習日拒絕', async () => {
  now = taipeiDate(DEMO_DATE, '00:00')
  await checkIn(missingId)
  now = taipeiDate(DEMO_DATE, '23:59')
  await checkIn('mock-5')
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
  const password = server.demo.issuePassword()
  await expect(api.load()).rejects.toThrow('重新登入')
  const token = await server.signIn(password)
  await server.director(token).load()
  await server.signOut(token)
  await expect(server.director(token).load()).rejects.toThrow('重新登入')
})
it('更改共用密碼後，舊密碼與其他裝置的登入失效', async () => {
  const old = server.demo.issuePassword()
  const [mine, other] = [await server.signIn(old), await server.signIn(old)]
  await expect(server.director(mine).changePassword('12345678')).rejects.toThrow('太好猜')
  await server.director(mine).changePassword('minzu-2027-go')
  await server.director(mine).load()
  await expect(server.director(other).load()).rejects.toThrow('重新登入')
  await expect(server.signIn(old)).rejects.toThrow('不正確')
  await server.signIn('minzu-2027-go')
})
it('密碼錯誤 5 次後鎖定，期滿解除', async () => {
  const password = server.demo.issuePassword()
  for (let i = 0; i < 5; i++) await expect(server.signIn('x')).rejects.toThrow('不正確')
  await expect(server.signIn(password)).rejects.toThrow('15 分鐘')
  clock += 15 * 60_000 + 1
  await server.signIn(password)
})
it('補登與調整須選原因，保留簽到時間並留下異動紀錄', async () => {
  const signedId = 'mock-1'
  await expect(api.setAttendance(signedId, DEMO_DATE, 'leave', '腸胃炎')).rejects.toThrow('原因')
  await api.setAttendance(signedId, DEMO_DATE, 'leave', '已通知請假')
  await api.setAttendance(missingId, DEMO_DATE, 'absent', '確認未到校')
  const { records, audit } = await api.load()
  expect(records.find((r) => r.internId === signedId && r.date === DEMO_DATE)).toMatchObject({ status: 'leave', source: 'manual', checkInAt: expect.any(String) })
  expect(records.find((r) => r.internId === missingId && r.date === DEMO_DATE)?.checkInAt).toBeUndefined()
  expect(audit[0]).toMatchObject({ reason: '確認未到校', item: '未簽到改為缺席', internId: missingId, date: DEMO_DATE })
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
  await expect(api.setAttendance(missingId, '2027-03-25', 'present', '現場確認已到校')).rejects.toThrow('只能登記請假')
  await api.setAttendance(missingId, '2027-03-25', 'leave', '已通知請假')
})
it('匯入只保留班級與姓名，已在名冊者略過', async () => {
  const extra = { name: '新人', className: '301', phone: '0900000001' }
  expect(await api.importInterns([{ name: '吳承翰', className: '102' }, extra, extra])).toBe(1)
  const data = await api.load()
  expect(Object.keys(data.interns.at(-1)!).sort()).toEqual(['activeFrom', 'className', 'id', 'name'])
  expect(JSON.stringify(data)).not.toContain('0900000001')
})
it('回應遺失後以同一請求重送，取得原結果且只有一筆', async () => {
  server.demo.network = 'drop_response'
  await expect(checkIn(missingId, 'same')).rejects.toThrow('沒有收到')
  server.demo.network = 'ok'
  const at = now.toISOString()
  now = taipeiDate(DEMO_DATE, '07:50')
  expect(await checkIn(missingId, 'same')).toMatchObject({ checkedInAt: at })
  expect((await api.load()).records.filter((r) => r.internId === missingId && r.date === DEMO_DATE)).toHaveLength(1)
})
it('結案須確認未簽到者；之後有變動會重新開啟', async () => {
  await expect(api.closeDay(false)).rejects.toThrow('請先確認')
  await api.closeDay(true)
  expect((await api.load()).closures[0]).toMatchObject({ date: DEMO_DATE, unresolved: 3 })
  await checkIn(missingId)
  expect((await api.load()).closures).toEqual([])
  await api.closeDay(true)
  await api.setAttendance('mock-5', DEMO_DATE, 'leave', '已通知請假')
  const { closures, audit } = await api.load()
  expect(closures).toEqual([])
  expect(audit.filter((a) => a.item.includes('重新開啟'))).toHaveLength(2)
})
it('實習結束後停止簽到與姓名選單，可封存與刪除，異動紀錄不含姓名', async () => {
  await expect(api.setArchived(true)).rejects.toThrow('結束後')
  await api.setAttendance(missingId, DEMO_DATE, 'present', '現場確認已到校')
  now = taipeiDate('2027-04-03', '07:10')
  expect((await server.public.getInfo()).classes).toEqual([])
  await expect(checkIn('mock-1')).rejects.toThrow('已結束')
  await expect(api.deleteInternshipData(true, '確認刪除')).rejects.toThrow('先封存')
  await api.setArchived(true)
  await expect(api.setAttendance(missingId, DEMO_DATE, 'absent', '確認未到校')).rejects.toThrow('已封存')
  await expect(api.deleteInternshipData(false, '確認刪除')).rejects.toThrow('報表')
  await expect(api.deleteInternshipData(true, '刪除')).rejects.toThrow('請輸入')
  await api.deleteInternshipData(true, '確認刪除')
  const { interns, records, audit } = await api.load()
  expect([interns, records]).toEqual([[], []])
  expect(audit[0]!.item).toContain('8 位實習生')
  expect(JSON.stringify(audit)).not.toMatch(/陳柏睿|林予安/)
})

it('心情與留言須先簽到、每日一次，且不含作者', async () => {
  await expect(server.public.sendMood('not-checked-in', 5)).rejects.toThrow('請先完成')
  await expect(server.public.sendMessage('not-checked-in', '加油')).rejects.toThrow('請先完成')
  await checkIn(missingId, 'mine')
  await server.public.sendMood('mine', 1)
  await server.public.sendMood('mine', 1)
  await expect(server.public.sendMessage('mine', '打給我 0912-345-678')).rejects.toThrow('電話')
  const wall = await server.public.sendMessage('mine', ' 一起加油 ')
  expect(wall).toHaveLength(3)
  expect(await server.public.sendMessage('mine', '第二則')).toEqual(wall)
  const { pulse, records } = await api.load()
  expect(pulse).toMatchObject({ responses: 5, average: 3.4 })
  expect(Object.keys(pulse.messages.at(-1)!).sort()).toEqual(['body', 'id'])
  expect(Object.keys(records.find((r) => r.id === 'mine')!)).not.toContain('mood')
  await api.removeMessage(pulse.messages.at(-1)!.id)
  const after = await api.load()
  expect(after.pulse.messages).toHaveLength(2)
  expect(after.audit[0]!.item).toBe('移除一則留言')
  expect(JSON.stringify(after.audit)).not.toContain('一起加油')
  now = taipeiDate('2027-03-25', '07:10')
  expect((await api.load()).pulse).toMatchObject({ responses: 0, average: null, messages: [] })
  await expect(server.public.sendMood('mine', 5), '前一天的簽到不能用').rejects.toThrow('請先完成')
})

it('花園以今天的簽到為憑，種下後不能更換，重送不會多澆水', async () => {
  await expect(server.public.gardenToday('not-checked-in')).rejects.toThrow('請先完成')
  await checkIn(missingId, 'mine')
  expect(await server.public.gardenToday('mine')).toMatchObject({ flower: null, stage: null })
  const planted = await server.public.gardenPlant('mine', 'tulip')
  expect(planted).toMatchObject({ flower: 'tulip', stage: 'seed', watered: true, garden: { species: [] } })
  expect(await server.public.gardenToday('mine')).toEqual({ ...planted, watered: false })
  await expect(server.public.gardenPlant('mine', 'daisy')).rejects.toThrow('不能更換')
  const credential = { readToken: planted.readToken }
  await expect(server.public.gardenSnapshot({ readToken: 'x' })).rejects.toThrow('失效')
  expect(await server.public.gardenSnapshot(credential)).toMatchObject({ exportable: false })
  await expect(server.public.gardenFinal(planted.readToken)).rejects.toThrow('還沒盛開')
  now = taipeiDate('2027-04-02', '07:30')
  await checkIn(missingId, 'last')
  expect((await server.public.gardenToday('last'))!.stage).toBe('bloom')
  expect(await server.public.gardenFinal(planted.readToken)).toMatchObject({ environment: 'test', garden: { exportable: true, final: false } })
})
