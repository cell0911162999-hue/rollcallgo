import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/** 前端程式碼任何人都看得到，誤填後端金鑰時直接中止建置 */
function assertPublicKey(key: string) {
  let role: unknown
  try { role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role } catch { /* 新式金鑰不是 JWT */ }
  if (!key.startsWith('sb_publishable_') && role !== 'anon') {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY 必須是 publishable 或 anon key，不可使用 secret 或 service_role key')
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const live = Boolean(env.VITE_SUPABASE_URL)
  if (live) assertPublicKey(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '')
  return {
    // 相對路徑搭配 HashRouter，部署到 GitHub Pages 的 /<repo>/ 子路徑時不需另外設定。
    base: './',
    plugins: [react()],
    resolve: {
      alias: { '#backend': fileURLToPath(new URL(`./src/services/backend.${live ? 'supabase' : 'prototype'}.ts`, import.meta.url)) },
    },
  }
})
