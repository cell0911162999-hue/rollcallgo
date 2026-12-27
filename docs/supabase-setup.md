# Supabase 設定步驟

先建立**測試專案**，只放虛構資料。正式專案等實機測試與告知同意完成後，再用相同步驟另建一個。

全程使用 Supabase 網頁後台，不需安裝軟體。後台選單名稱可能隨改版略有不同。

**不要給任何人（包含 AI 助理）：** 資料庫密碼、secret key、service_role key、主任的共用密碼。

## 1. 建立專案

1. 登入 supabase.com，建立新專案，名稱如 `rollcallgo-test`。
2. 地區選離臺灣近的，例如 Tokyo 或 Singapore。
3. 資料庫密碼自行保存。網站用不到，日後備份才需要。

## 2. 建立資料表

在 **SQL Editor** 依序貼上並執行，每個檔案各執行一次：

1. `supabase/migrations/20261224000100_schema.sql`
2. `supabase/migrations/20261224000200_security.sql`
3. `supabase/migrations/20261224000300_functions.sql`
4. `supabase/migrations/20261224000400_service_role.sql`
5. `supabase/migrations/20261224000500_session_check.sql`
6. `supabase/migrations/20261227000100_garden.sql`
7. `supabase/seed.sql`（虛構資料，**只用於測試專案**）

## 3. 關閉註冊並設定共用密碼

1. **Authentication** 的登入設定：關閉「Allow new users to sign up」。
   Email 登入方式須保持開啟，否則主任無法登入。
2. **Authentication > Users** 新增一位使用者，並勾選自動確認：
   - Email：`director@rollcallgo.invalid`（固定名稱，不是真實信箱，不會寄信）
   - Password：所有主任共用的密碼，至少 8 個字，不要使用生日、電話或校名
3. 在 SQL Editor 執行，授予主任權限：

```sql
insert into public.directors select id from auth.users where email = 'director@rollcallgo.invalid';
```

主任登入時只需輸入密碼。之後可在設定頁更改，其他裝置會立即登出。忘記密碼時，在 Users 刪除該使用者後重做步驟 2 與 3。

## 4. 部署簽到函式

1. 在 **Edge Functions** 用後台編輯器新增函式，名稱必須是 `public-api`。
2. 貼上 `supabase/functions/public-api/index.ts` 的全部內容並部署。
3. 在函式設定中**關閉 Verify JWT**。實習生免登入，開啟時會無法簽到。
4. 不需設定金鑰，Supabase 會自動提供。只有網站網址改變時，才需在 Secrets 新增 `ALLOWED_ORIGINS`，例如 `https://example.github.io`。

## 5. 連接網站

在 **Project Settings > API Keys** 取得兩個可公開的值：

- 專案網址，例如 `https://xxxx.supabase.co`
- publishable key，開頭為 `sb_publishable_`

兩者會出現在網頁程式碼中，本來就設計成可公開；資料由 RLS 與 Edge Function 保護。
建置時設為 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_PUBLISHABLE_KEY`。誤填 secret key 時，建置會中止。

## 6. 驗收

- 手機開啟簽到頁，頁尾顯示「測試環境」，選班級與姓名後能簽到。
- 另一台裝置開啟 `#/director` 登入，顯示「即時同步中」，且看得到剛才的簽到。
- 未登入時，直接查詢資料表應被拒絕。
- 確認頻率限制依使用者來源計數：不同網路的裝置不應互相影響。

## 升級既有專案：實習花園

花園預設關閉，套用後畫面與簽到都不會改變。先在測試專案完成，再處理正式專案。

1. 正式專案先匯出報表備份。
2. 在 SQL Editor 執行一次 `supabase/migrations/20261227000100_garden.sql`。只新增資料表、函式與一個開關，不更動既有資料。
3. 重新部署 `public-api`。順序不可顛倒：先資料庫，再函式，最後才是網站。舊版網站可繼續使用。
4. 測試專案由管理者在 SQL Editor 開啟（網站的開關完成前暫用）：

```sql
update public.settings set garden_enabled = true;
```

**停用：** 將上面的 `true` 改為 `false`。花園立即停止，已種下的花保留，簽到不受影響。一般情況只需停用，不需移除資料表。
**撤銷所有唯讀憑證：** `delete from private.garden_tokens;`

正式專案的建立與上線時程見[正式上線步驟](go-live.md)。
