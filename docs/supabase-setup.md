# Supabase 設定步驟

先建立**測試專案**，只放虛構資料。正式專案等實機測試與告知同意完成後，再用相同步驟另建一個。

全程使用 Supabase 網頁後台，不需安裝軟體。後台選單名稱可能隨改版略有不同。

**不要給任何人（包含 AI 助理）：** 資料庫密碼、secret key、service_role key、主任的啟用碼與 6 碼。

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
5. `supabase/migrations/20261224000500_director_devices.sql`
6. `supabase/seed.sql`（虛構資料，**只用於測試專案**）

## 3. 關閉公開註冊

**Authentication** 的登入設定：關閉「Allow new users to sign up」。Email 登入方式須保持開啟，主任登入會用到，但不會寄信，也不需輸入 email。

主任帳號在第一次啟用手機時自動建立，不需在後台新增。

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

## 6. 啟用主任的手機

1. 第一位主任：在 SQL Editor 執行下列指令取得啟用碼。24 小時內有效，只能用一次。

```sql
select private.issue_activation(id) from public.directors where title = '主任一';
```

2. 手機開啟 `#/director`，輸入啟用碼並設定 6 碼。之後在這支手機只需輸入 6 碼。
3. 其他主任：由已登入的主任在設定頁的「主任」產生啟用碼。職稱也在那裡修改。
4. 換手機或遺失時，在同一處停用手機，再產生新的啟用碼。所有主任的手機都無法使用時，回到步驟 1。

請固定使用同一個瀏覽器。清除瀏覽資料、或 iPhone 的 Safari 超過 7 天沒開啟網站時，可能需要重新啟用。

## 7. 驗收

- 手機開啟簽到頁，頁尾顯示「測試環境」，選班級與姓名後能簽到。
- 主任的手機輸入 6 碼登入，顯示「即時同步中」，且看得到剛才的簽到。
- 未登入時，直接查詢資料表應被拒絕。
- 確認頻率限制依使用者來源計數：不同網路的裝置不應互相影響。

## 正式專案另需

- 執行 `update public.app_environment set name = 'official';`，並且不執行 `seed.sql`。
- 確認方案。免費專案閒置一段時間會自動暫停，實習開始前須確認專案運作中，並了解備份方式。
- 姓名選單預設關閉。取得本人同意後，由主任在設定頁開啟。
