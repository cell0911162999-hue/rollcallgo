import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // 相對路徑搭配 HashRouter，部署到 GitHub Pages 的 /<repo>/ 子路徑時不需另外設定。
  base: './',
  plugins: [react()],
})
