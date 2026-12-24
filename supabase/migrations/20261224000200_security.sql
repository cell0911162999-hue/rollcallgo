-- 權限模型：
--   讀取：authenticated 依 RLS 讀取；anon 完全無權限。
--   寫入：任何前端角色都不能直接寫表，一律走下一個 migration 的函式。

create function private.is_director() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles where user_id = (select auth.uid()) and role = 'director'
  )
$$;

create function private.my_intern_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select intern_id from public.profiles where user_id = (select auth.uid())
$$;

alter table public.app_environment enable row level security;
alter table public.settings enable row level security;
alter table public.interns enable row level security;
alter table public.intern_contacts enable row level security;
alter table public.profiles enable row level security;
alter table public.attendance_records enable row level security;
alter table public.correction_requests enable row level security;
alter table public.contact_logs enable row level security;
alter table public.audit_log enable row level security;

-- Supabase 預設會把 public 的資料表權限授予 anon 與 authenticated，先全部收回
revoke all on public.app_environment, public.settings, public.interns, public.intern_contacts,
  public.profiles, public.attendance_records, public.correction_requests, public.contact_logs,
  public.audit_log from public, anon, authenticated;
grant select on public.app_environment, public.settings, public.interns, public.intern_contacts,
  public.profiles, public.attendance_records, public.correction_requests, public.contact_logs,
  public.audit_log to authenticated;

-- 已註冊但沒有 profile 的帳號，下列政策一律不成立
create policy read_environment on public.app_environment for select to authenticated
  using ((select private.is_director()) or (select private.my_intern_id()) is not null);
create policy read_settings on public.settings for select to authenticated
  using ((select private.is_director()) or (select private.my_intern_id()) is not null);
create policy read_interns on public.interns for select to authenticated
  using ((select private.is_director()) or id = (select private.my_intern_id()));
create policy read_contacts on public.intern_contacts for select to authenticated
  using ((select private.is_director()));
create policy read_profiles on public.profiles for select to authenticated
  using ((select private.is_director()) or user_id = (select auth.uid()));
create policy read_attendance on public.attendance_records for select to authenticated
  using ((select private.is_director()) or intern_id = (select private.my_intern_id()));
create policy read_corrections on public.correction_requests for select to authenticated
  using ((select private.is_director()) or intern_id = (select private.my_intern_id()));
create policy read_contact_logs on public.contact_logs for select to authenticated
  using ((select private.is_director()));
create policy read_audit on public.audit_log for select to authenticated
  using ((select private.is_director()));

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
    coalesce(v_row ->> 'id', v_row ->> 'user_id', v_row ->> 'intern_id'),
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
create trigger audit after insert or update or delete on public.profiles
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.settings
  for each row execute function private.write_audit();
create trigger audit after insert or update or delete on public.correction_requests
  for each row execute function private.write_audit();

create function private.reject_audit_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '稽核紀錄只能新增，不可修改或刪除';
end $$;
create trigger append_only before update or delete or truncate on public.audit_log
  for each statement execute function private.reject_audit_change();
