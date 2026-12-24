/** 連線版：Supabase。由 vite.config.ts 依環境變數選用，不含任何模擬資料 */
import type { Server } from './api'
import { createSupabaseServer } from './supabaseServer'

export const server: Server = createSupabaseServer()
