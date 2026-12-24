# RollCall GO! 到校・到位

雙語實習生出勤管理系統。目前為前端介面原型，只含虛構資料，沒有連線任何資料庫。

- **實習生：** 免登入。選擇班級與姓名後按下簽到，由系統記錄時間。實習日全天可簽到，不讀取定位。
- **人事主任：** 以獨立管理員帳號登入，用手機即可掌握各班到齊情況、補登與請假、管理名冊、匯出報表與管理資料保存。

採信任制：任何人都能替名單上的實習生按下簽到。紀錄不能證明是本人操作。

## 使用的資料

只保存姓名、實習班級與必要出勤紀錄。不蒐集聯絡方式、學號、學校、照片、定位或裝置識別資訊，也沒有任何追蹤或分析工具。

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
- 所有原型工具都在「原型・虛構資料」按鈕裡，包含主任登入入口。可切換模擬日期與時刻，預設為 2027-03-24 07:10。
- 3/24 部分人員已有示範紀錄，可用「換到下一個實習日」重新測試。
- 登入前可模擬網路中斷；主任登入後可模擬其他人簽到與即時連線中斷。
- 正式模式沒有任何資料來源，只顯示尚未啟用。

## 程式結構

| 路徑 | 內容 |
| --- | --- |
| `src/domain/` | 出勤判定、時區、名冊驗證等純函式 |
| `src/services/api.ts` | 後端介面：免登入的 `PublicApi` 與主任的 `DirectorApi` |
| `src/services/mockServer.ts` | 瀏覽器內的模擬後端 |
| `src/data/mock.ts` | 虛構測試資料 |
| `src/services/deviceStorage.ts` | 只存在本機的選擇與旅程紀念 |
| `src/pages/CheckInPage.tsx` | 免登入簽到頁 |
| `src/pages/JourneyPage.tsx` | 實習旅程與紀念畫面 |
| `public/sw.js` | PWA 離線開啟畫面，不快取任何簽到請求 |
| `src/pages/director/` | 主任端畫面，進入時才下載 |
| `src/pages/director/useBoardLayout.ts` | 班級排序與避免畫面跳動 |
| `supabase/migrations/` | 資料表、RLS 與函式草案，尚未套用到任何 Supabase 專案 |
| `supabase/tests/` | 以 PGlite 執行 migration 的權限與流程測試 |

PWA 只能在 HTTPS 或 `localhost` 使用。

規格與待辦見[後端規劃](docs/backend-plan.md)，既有資料庫的清除步驟見[個資欄位清除方案](docs/data-minimization-migration.md)。

## 部署

`.github/workflows/deploy-pages.yml` 為預留的 GitHub Pages 流程，只能手動觸發，尚未執行過。

## 資料安全

不得提交真實個資、密碼、service_role key 或任何名冊檔案（`.xlsx`、`.csv` 已列入 `.gitignore`）。
