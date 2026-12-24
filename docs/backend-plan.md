# 後端規劃

## 現況

| 項目 | 資料庫（`supabase/migrations/`） | 前端 |
| --- | --- | --- |
| 權限 | 已寫好 RLS 與函式授權，本地測試通過 | 模擬過濾 |
| 簽到 | `check_in` 使用資料庫時間並計算距離 | 模擬時鐘與四種模擬定位 |
| 出勤調整、更正申請 | `set_attendance`、`submit_correction`、`review_correction` | 可操作，使用模擬資料 |
| 稽核 | `audit_log` 由觸發器寫入，禁止修改與刪除 | 模擬異動紀錄 |
| 名冊、設定 | `import_interns`、`save_intern`、`save_settings` 等 | 可操作，使用模擬資料 |
| 身分驗證 | `profiles` 存放角色 | 尚未串接 Supabase Auth |
| 即時同步 | 已將出勤與申請加入 publication | 尚未串接 |

測試以 PGlite 執行，`auth` 結構與預設授權是模擬的。套用到真實 Supabase 後須再驗證一次。

## 設計決定

- **測試與正式使用兩個 Supabase 專案。** 套用相同 migration，資料完全分開，不靠欄位或前端切換來隔離。`app_environment` 預設為 `test`，正式專案須明確改為 `official`。
- **前端不能直接寫表。** `authenticated` 只有 SELECT，寫入一律走函式，在同一交易內檢查權限並留下稽核。
- **不接受用戶端時間。** `check_in` 沒有時間參數；可指定時間的內部函式未開放。
- **不保存原始座標。** 只存與學校的距離及精確度。用戶端回報的位置可以偽造，不作為到場證明。
- **聯絡資料獨立成表**，只有主任可讀。稽核只記錄聯絡資料有變更，不記錄內容。
- **角色由管理者設定。** 註冊帳號本身不會取得任何資料，須另外建立 `profiles`。

## 尚未處理

- Supabase Auth 登入方式，以及實習生帳號與名冊的綁定流程
- 以 Supabase 實作 `Repository`，並核對 `app_environment`
- 瀏覽器 Geolocation API
- Realtime 訂閱
- 個資告知同意、保存期限與刪除方式（稽核表含姓名與請假原因）
- GitHub Pages 正式部署

前端只能使用 publishable / anon key。service_role key 與資料庫密碼不得出現在前端、repo 或 `VITE_` 變數中。
