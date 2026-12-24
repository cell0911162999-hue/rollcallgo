/**
 * Supabase 連線設定的預留讀取點。Phase 1 不會建立任何連線。
 * 前端只允許使用 anon / publishable key；權限由資料庫 RLS 把關。
 */
export const supabaseConfig = {
  url: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
}
