-- 權限模型：
--   anon：沒有任何資料表或函式權限。
--   authenticated：只有列在 directors 的帳號能透過 RLS 讀取，且不能直接寫表。
--   免登入簽到：前端呼叫 Edge Function，由它以 service_role 執行下一個 migration 的 public_* 函式。

create function private.is_director() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.directors where user_id = (select auth.uid()))
$$;

alter table public.app_environment enable row level security;
alter table public.settings enable row level security;
alter table public.interns enable row level security;
alter table public.intern_contacts enable row level security;
alter table public.directors enable row level security;
alter table public.attendance_records enable row level security;
alter table public.contact_logs enable row level security;
alter table public.admin_notes enable row level security;
alter table public.day_closures enable row level security;
alter table public.audit_log enable row level security;

-- Supabase 預設會把 public 的資料表權限授予 anon 與 authenticated，先全部收回
revoke all on public.app_environment, public.settings, public.interns, public.intern_contacts,
  public.directors, public.attendance_records, public.contact_logs,
  public.admin_notes, public.day_closures, public.audit_log from public, anon, authenticated;
grant select on public.app_environment, public.settings, public.interns, public.intern_contacts,
  public.directors, public.attendance_records, public.contact_logs,
  public.admin_notes, public.day_closures, public.audit_log to authenticated;

do $$
declare t text;
begin
  foreach t in array array['app_environment', 'settings', 'interns', 'intern_contacts', 'directors',
                           'attendance_records', 'contact_logs', 'admin_notes', 'day_closures', 'audit_log'] loop
    execute format('create policy director_read on public.%I for select to authenticated using ((select private.is_director()))', t);
  end loop;
end $$;

-- 稽核 -----------------------------------------------------------------------

create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_op = 'UPDATE' and v_old = v_new then return null; end if;
  insert into public.audit_log (actor, action, table_name, row_id, intern_id, old_data, new_data, reason)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'intern_id', v_row ->> 'date'),
    case when tg_table_name = 'interns' then (v_row ->> 'id')::uuid else (v_row ->> 'intern_id')::uuid end,
    -- 聯絡資料只記錄「有變更」，不把手機與信箱複製進稽核表
    case when tg_table_name <> 'intern_contacts' then v_old end,
    case when tg_table_name <> 'intern_contacts' then v_new end,
    nullif(current_setting('app.reason', true), '')
  );
  return null;
end $$;

create trigger audit after insert or update or delete on public.attendance_records
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.interns
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.intern_contacts
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.directors
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.admin_notes
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.day_closures
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.settings
  for each row execute function private.write_audit();

create function private.reject_audit_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '稽核紀錄只能新增，不可修改或刪除';
end $$;
create trigger append_only before update or delete or truncate on public.audit_log
  for each statement execute function private.reject_audit_change();
