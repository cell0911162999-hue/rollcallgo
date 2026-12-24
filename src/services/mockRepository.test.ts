import { beforeEach, expect, it } from 'vitest'
import { DEMO_DATE } from '../data/mock'
import { taipeiDate } from '../domain/time'
import type { GpsResult } from '../domain/types'
import { createMockRepository } from './mockRepository'

const good: GpsResult = { kind: 'reading', reading: { distanceM: 30, accuracyM: 10 } }
const missingId = 'mock-t101-2'
let now = new Date()
let repo = createMockRepository(() => now)
beforeEach(() => {
  now = taipeiDate(DEMO_DATE, '08:20')
  repo = createMockRepository(() => now)
})

it('簽到由資料端決定狀態與時間，且不可重複', async () => {
  const r = await repo.checkIn(missingId, good)
  expect(r).toMatchObject({ status: 'late', checkInAt: now.toISOString() })
  await expect(repo.checkIn(missingId, good)).rejects.toThrow('已完成簽到')
})
it('定位異常保留紀錄並註記原因', async () => {
  expect(await repo.checkIn(missingId, { kind: 'denied' })).toMatchObject({ status: 'gps_issue', note: expect.any(String) })
})
it('時段外、非實習日與請假者不可簽到', async () => {
  await expect(repo.checkIn('mock-t202-1', good)).rejects.toThrow('請假')
  now = taipeiDate(DEMO_DATE, '09:00')
  await expect(repo.checkIn(missingId, good)).rejects.toThrow('截止')
  now = taipeiDate('2027-03-27', '07:30')
  await expect(repo.checkIn(missingId, good)).rejects.toThrow('不是實習日')
})
it('實習生只取得自己的資料，且不含聯絡資訊', async () => {
  const data = await repo.load({ role: 'intern', internId: missingId })
  expect(data.interns).toHaveLength(1)
  expect(data.interns[0]).not.toHaveProperty('phone')
  expect(data.interns[0]).not.toHaveProperty('email')
  expect(data.records.every((r) => r.internId === missingId)).toBe(true)
})
it('匯入時同編號更新、不重複建立', async () => {
  const draft = { code: 'T102-2', name: '吳承翰', className: '201', university: '' }
  await repo.importInterns([draft])
  const { interns } = await repo.load({ role: 'director' })
  expect(interns).toHaveLength(8)
  expect(interns.find((i) => i.code === 'T102-2')?.className).toBe('201')
  await expect(repo.saveIntern(draft)).rejects.toThrow('已存在')
})

it('主任調整須填原因，保留簽到時間並留下異動紀錄', async () => {
  const gpsId = 'mock-t201-1'
  await expect(repo.setAttendance(gpsId, DEMO_DATE, 'present', ' ')).rejects.toThrow('原因')
  await repo.setAttendance(gpsId, DEMO_DATE, 'present', '現場確認')
  const { records, audit } = await repo.load({ role: 'director' })
  expect(records.find((r) => r.internId === gpsId && r.date === DEMO_DATE)).toMatchObject({
    status: 'present', checkInAt: expect.any(String), gps: { distanceM: 860 },
  })
  expect(audit[0]).toMatchObject({ reason: '現場確認', summary: expect.stringContaining('定位異常改為準時') })
})
it('未來日期只能登記請假，非實習日不可調整', async () => {
  await expect(repo.setAttendance(missingId, '2027-03-25', 'present', 'x')).rejects.toThrow('只能登記請假')
  await repo.setAttendance(missingId, '2027-03-25', 'leave', '事假')
  await expect(repo.setAttendance(missingId, '2027-03-27', 'leave', 'x')).rejects.toThrow('不是實習日')
})
it('更正申請核准後才生效，不可重複送出或重複審核', async () => {
  const status = async () =>
    (await repo.load({ role: 'director' })).records.find((r) => r.internId === missingId && r.date === DEMO_DATE)?.status
  await repo.submitCorrection(missingId, DEMO_DATE, 'present', '忘記簽到')
  expect(await status()).toBeUndefined()
  await expect(repo.submitCorrection(missingId, DEMO_DATE, 'late', '再送')).rejects.toThrow('待審核')
  const mine = await repo.load({ role: 'intern', internId: missingId })
  expect(mine.corrections).toHaveLength(1)
  expect(mine.audit).toEqual([])
  const id = mine.corrections[0]!.id
  await expect(repo.reviewCorrection(id, false, '')).rejects.toThrow('原因')
  await repo.reviewCorrection(id, true, '')
  expect(await status()).toBe('present')
  await expect(repo.reviewCorrection(id, true, '')).rejects.toThrow('已經審核')
})
