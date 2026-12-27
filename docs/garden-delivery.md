# 實習花園交付報告

日期：2026-12-27。工作分支 `claude/intelligent-gauss-cir3hj`。

個人的花在簽到或選種後立即更新；共同花園每 20 秒讀取一次匿名快照，**不是即時推播**。

## 目前狀態

| 環境 | 花園後端 | 網站 | 開關 |
| --- | --- | --- | --- |
| 測試專案 | 已安裝 | 線上網址已連接 | 主任已開啟 |
| 正式專案 | 尚未安裝 | 尚未連接 | — |

`main` 沒有更動。

## 主要檔案

- 規則：`src/domain/garden.ts`、`src/domain/gardenIds.ts`
- 插畫與畫面：`src/components/garden/`、`src/pages/GardenPage.tsx`、`src/styles/garden.css`
- 接入點：`src/pages/CheckInPage.tsx`、`src/pages/JourneyPage.tsx`、主任設定的 `RetentionSection.tsx`
- 圖片匯出：`src/services/gardenExport.ts`
- 資料庫：`supabase/migrations/20261227000100_garden.sql`
- 後端函式：`supabase/functions/public-api/index.ts`

## 權限

| 對象 | 花園資料表 | 可執行的花園函式 |
| --- | --- | --- |
| 未登入 | 無 | 無，只能透過 `public-api` |
| `public-api`（service_role） | 無 | `public_garden_today`、`plant`、`snapshot`、`final` |
| 主任 | 無 | `set_garden_enabled` |

欄位與各動作回傳的內容見[後端說明](backend-plan.md)。

## 測試結果

| 項目 | 結果 |
| --- | --- |
| `npm run typecheck`、`npm run build` | 通過 |
| `npm test` | 131 項通過；另 8 項需要本機 Supabase，分開執行 |
| 本機 Supabase（`live.test.ts`） | 8 項通過 |
| 瀏覽器模擬：簽到、主任後台、花園 | 通過，寬度 320 至 1440 |
| 瀏覽器連接本機 Supabase：花園全程 | 通過 |

已涵蓋：同日重送 100 次不多澆水、兩支手機同時選不同花只成立一種、臺北時間換日、補課與停課、縮短日期、憑證過期或偽造、直接讀寫資料表被拒、未滿 3 人不公開花種、離線或失敗不顯示成功、花園故障不影響簽到、封存與刪除、減少動態效果。

## 尚未驗證

- iPhone Safari、Android Chrome、LINE 內建瀏覽器與已安裝的 PWA 實機，尤其是儲存紀念圖。
- 實際的報讀器（VoiceOver、TalkBack）。
- 雲端測試專案上的實際選種、澆水與最後一天，待試用期間確認。
- 多人同時使用同一個校園網路。

## 實機確認清單

1. 簽到成功後選種，關掉網頁再打開，花還在。
2. 隔天簽到，花自動長大。
3. 第 3 人選種後，共同花園出現大家的花種。
4. 最後一天儲存紀念圖，確認圖片進到手機相簿，且標示「測試環境」。
5. 在 LINE 內重做第 1 與第 4 項。

## 安裝到正式專案

依[升級步驟](supabase-setup.md)：先資料庫，再後端函式，最後才是網站。安裝後保持關閉，由主任決定何時開啟。

## 停用與回復

主任在設定頁關閉「實習花園」即可，立即生效，種下的花保留，簽到不受影響。網站可退回前一版，資料庫不需還原。
