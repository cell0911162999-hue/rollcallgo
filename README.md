# RollCall GO! 到校・到位

雙語實習生出勤管理系統。目前為前端介面原型，只含虛構資料，沒有連線任何資料庫。

- **實習生：** 免登入。選擇班級與姓名後按下簽到，由系統記錄時間與定位。另有 My Teaching Journey 實習旅程。
- **人事主任：** 以獨立管理員帳號登入，查看 Morning Briefing、聯繫與補登、每日結案、管理名冊與匯出報表。

採信任制：任何人都能替同意公開的實習生按下簽到，GPS 也可以偽造。紀錄不能證明是本人操作。

## 開發

需要 Node.js 22.12 以上，不需設定任何環境變數。

```bash
npm ci
npm run dev        # 開發伺服器
npm run typecheck  # TypeScript 檢查
npm test           # 單元測試與資料庫測試（不需安裝 PostgreSQL）
npm run build      # 型別檢查並輸出至 dist/
```

## 原型操作

- 開啟首頁即為簽到頁，`#/director` 為主任端。
- 主任登入頁的「產生示範帳密並填入」會隨機產生密碼，只存在該分頁的記憶體，原始碼中沒有任何密碼。
- 名冊與出勤存在分頁記憶體，重新整理即還原。簽到後在同一分頁登入主任端，可看到結果。
- 頂端「模擬時間」可切換日期與時刻，預設為 2027-03-24 08:20。
- 簽到頁下方「原型工具」可模擬各種定位結果與網路中斷，也可選「本機實測」使用真實定位。
- 測試地點預設為經緯度 0, 0（海上）。實測前，請到主任端「設定」讀取目前位置並設為中心。
- 正式模式沒有任何資料來源，只顯示尚未啟用。

## 程式結構

| 路徑 | 內容 |
| --- | --- |
| `src/domain/` | 出勤判定、時區、定位範圍、名冊驗證等純函式 |
| `src/services/api.ts` | 後端介面：免登入的 `PublicApi` 與主任的 `DirectorApi` |
| `src/services/mockServer.ts` | 瀏覽器內的模擬後端 |
| `src/data/mock.ts` | 虛構測試資料 |
| `src/services/location.ts` | 原生 Geolocation API、模擬情境、內建瀏覽器偵測 |
| `src/services/deviceStorage.ts` | 只存在本機的選擇與旅程紀念 |
| `src/pages/CheckInPage.tsx` | 免登入簽到頁 |
| `src/pages/JourneyPage.tsx` | 實習旅程與紀念畫面 |
| `public/sw.js` | PWA 離線開啟畫面，不快取任何簽到請求 |
| `src/pages/director/` | 主任端畫面 |
| `supabase/migrations/` | 資料表、RLS 與函式草案，尚未套用到任何 Supabase 專案 |
| `supabase/tests/` | 以 PGlite 執行 migration 的權限與流程測試 |

瀏覽器定位與 PWA 只能在 HTTPS 或 `localhost` 使用。

規格與待辦見 [後端規劃](docs/backend-plan.md)。

## 部署

`.github/workflows/deploy-pages.yml` 為預留的 GitHub Pages 流程，只能手動觸發，尚未執行過。

## 資料安全

不得提交真實個資、密碼、service_role key 或任何名冊檔案（`.xlsx`、`.csv` 已列入 `.gitignore`）。
