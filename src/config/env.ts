/** 前端只能使用可公開的 publishable（anon）key；權限由資料庫 RLS 與 Edge Function 把關 */
export const supabaseConfig = {
  url: String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, ''),
  key: String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''),
}
