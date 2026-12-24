-- Supabase 預設會把 public 的函式授權給 service_role。主任專用函式本身會檢查身分，
-- 仍全部收回，讓 Edge Function 只能執行 public_* 與頻率限制函式。
revoke execute on function
  public.set_attendance(uuid, date, public.attendance_status, text),
  public.save_intern(text, text, uuid), public.import_interns(jsonb), public.set_intern_active(uuid, boolean),
  public.save_settings(text, date, date, date[], date[]), public.close_day(boolean),
  public.set_roster_public(boolean), public.set_archived(boolean), public.delete_internship_data(boolean, text),
  public.day_pulse(), public.remove_message(uuid), public.server_now()
from service_role;
revoke execute on all functions in schema private from service_role;
