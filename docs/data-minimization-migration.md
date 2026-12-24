# 個資欄位清除方案

適用於已套用舊版草案、仍有非必要個資欄位的資料庫。

**目前狀態：** 專案的 migration 從未套用到任何 Supabase 專案，因此沒有資料需要清除。
`supabase/migrations/` 已改為最小化版本，新建資料庫直接使用即可。

若日後發現其他資料庫（例如曾手動建立的測試專案）仍有舊欄位，依下列步驟處理。
**第 4 步起會永久刪除資料，須先取得主任書面確認。**

## 1. 盤點

只讀取結構，不讀取內容：

```sql
select table_name, column_name from information_schema.columns
where table_schema = 'public'
  and column_name ~ 'phone|email|line|code|university|note|consent|lat|lng|distance|accuracy|receipt|request|device'
order by 1, 2;
```

另確認 `intern_contacts`、`contact_logs`、`admin_notes` 是否存在，以及 `audit_log` 是否有 `old_data`、`new_data`。

## 2. 停止寫入

停用簽到頁，主任暫停修改，避免清除途中產生新資料。

## 3. 備份與確認

- 匯出仍需保留的內容：姓名、班級、出勤日期、時間與狀態。
- 完整備份只由主任保管，加密存放，並約定銷毀日期。備份本身也含有要清除的個資。
- 把盤點結果、各表筆數與預計刪除的欄位交給主任確認。

## 4. 轉移到新資料庫

建議建立新的 Supabase 專案，不在舊資料庫上刪欄位。這樣舊個資不會殘留在新專案的備份與稽核中，出錯時也能退回。

| 舊欄位 | 新欄位 |
| --- | --- |
| `interns.id`、`name`、`class_name` | 沿用 |
| `roster_since`、`inactive_since` | `active_from`、`inactive_since` |
| `attendance_records` 的識別碼、人員、日期、狀態、`check_in_at` | 沿用 |
| 有 `request_id` | `source = 'self'`，否則為 `'manual'` |
| 聯絡資料、實習編號、學校、備註、憑證編號、定位、聯繫紀錄 | 不轉移 |
| 舊 `audit_log` | 不轉移，內容可能含姓名與請假原因 |

轉移前先檢查同班同名者，新資料庫不允許重複。舊稽核若依規定須保存，由主任另行封存。

## 5. 驗證

- 比對兩邊的人數、各日各狀態筆數。
- 在新資料庫重跑第 1 步，結果應為空。
- 以未登入身分確認讀不到任何資料表。

## 6. 銷毀舊資料

主任確認新資料庫無誤後，刪除舊專案。供應商備份依其保留期限失效，屆時再銷毀第 3 步的備份。
