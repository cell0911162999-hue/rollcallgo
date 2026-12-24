/** 原型：瀏覽器內的模擬後端與虛構資料。由 vite.config.ts 依環境變數選用 */
import { DEMO_DATE, DEMO_TIME } from '../data/mock'
import type { Server } from './api'
import { clock } from './clock'
import { createMockServer } from './mockServer'

clock.set(DEMO_DATE, DEMO_TIME)
export const server: Server = createMockServer(clock.now)
