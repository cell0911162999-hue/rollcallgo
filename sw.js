// 只快取同網域的介面檔案，讓收訊不佳時仍能開啟畫面。
// 簽到與後端請求（非 GET 或跨網域）一律不經過快取，離線時不會顯示簽到成功。
const CACHE = 'rollcallgo-shell-v1'

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const response = await fetch('./', { cache: 'no-cache' })
    const html = await response.clone().text()
    await cache.put('./', response)
    const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1])
    await cache.addAll(assets)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('rollcallgo-') && key !== CACHE) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // 先連網，確保使用者拿到最新版本；失敗才用快取
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put('./', response.clone())
        return response
      } catch {
        return (await cache.match('./')) ?? Response.error()
      }
    })())
  } else if (url.pathname.includes('/assets/')) {
    // 檔名含內容雜湊，可直接使用快取。忽略 Vary，否則模組載入帶的 Origin 會讓比對失敗
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(request, { ignoreVary: true })
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })())
  }
})
