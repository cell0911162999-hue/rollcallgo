/**
 * 簽到成功畫面的內容，只留在記憶體。從花園或旅程按返回時才能回到同一個畫面，
 * 重新整理或關閉網頁後即消失，不寫入裝置。
 */
let kept: { key: string; value: unknown } | null = null

export const receiptMemory = {
  /** key 為瀏覽紀錄中該頁的識別碼，重新進入首頁時不會誤用 */
  read: <T>(key: string): T | null => (kept?.key === key ? kept.value as T : null),
  save: (key: string, value: unknown) => { kept = { key, value } },
  clear: () => { kept = null },
}
