# RollCall GO! 到校・到位

雙語實習生出勤管理系統。目前為 Phase 1：可操作的前端介面原型，只含虛構資料。

身分驗證、GPS 驗證、資料庫與跨裝置同步**都還沒有實作**，詳見 [後端串接規劃](docs/backend-plan.md)。

## 開發

需要 Node.js 22.12 以上，不需設定任何環境變數。

```bash
npm ci
npm run dev        # 開發伺服器
npm run typecheck  # TypeScript 檢查
npm test           # 單元測試
npm run build      # 型別檢查並輸出至 dist/
```

## 原型操作

- 資料存在分頁記憶體中，重新整理即還原。同一分頁內登出再換身分，可看到另一端的變更。
- 頂端「模擬時間」可切換日期與時刻，用來觀察待簽到、遲到、未簽到、截止等狀態。預設為 2027-03-24 08:20。
- 正式模式沒有任何資料來源，只顯示尚未啟用。

## 程式結構

| 路徑 | 內容 |
| --- | --- |
| `src/domain/` | 出勤判定、時區、名冊驗證等純函式與測試 |
| `src/services/` | 資料存取介面 `Repository`、模擬實作、模擬時鐘與定位、Excel |
| `src/data/mock.ts` | 虛構測試資料 |
| `src/state/` | 登入身分、資料模式與資料載入 |
| `src/pages/`、`src/components/` | 主任端、實習生端畫面與共用元件 |
| `src/config/env.ts` | Supabase 公開設定的預留讀取點，目前未使用 |

## 部署

`.github/workflows/deploy-pages.yml` 為預留的 GitHub Pages 流程，只能手動觸發，尚未執行過。

## 資料安全

不得提交真實個資、密碼、service_role key 或任何名冊檔案（`.xlsx`、`.csv` 已列入 `.gitignore`）。
