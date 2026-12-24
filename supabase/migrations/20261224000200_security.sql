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
alter table public.directors enable row level security;
alter table public.attendance_records enable row level security;
alter table public.day_closures enable row level security;
alter table public.audit_log enable row level security;

-- Supabase 預設會把 public 的資料表權限授予 anon、authenticated 與 service_role，先全部收回。
-- service_role 只能呼叫 public_* 函式，Edge Function 即使有漏洞也無法直接讀寫名冊與出勤
revoke all on public.app_environment, public.settings, public.interns, public.directors,
  public.attendance_records, public.day_closures, public.audit_log from public, anon, authenticated, service_role;
grant select on public.app_environment, public.settings, public.interns, public.directors,
  public.attendance_records, public.day_closures, public.audit_log to authenticated;

do $$
declare t text;
begin
  foreach t in array array['app_environment', 'settings', 'interns', 'directors',
                           'attendance_records', 'day_closures', 'audit_log'] loop
    execute format('create policy director_read on public.%I for select to authenticated using ((select private.is_director()))', t);
  end loop;
end $$;

-- 稽核 -----------------------------------------------------------------------

create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_changes jsonb;
begin
  -- 整批刪除實習資料時只留一筆彙總，不逐筆複製被刪除的內容
  if current_setting('app.purge', true) = 'on' then return null; end if;
  select coalesce(jsonb_object_agg(k, case when k = 'name' then '"已變更"'::jsonb
    else jsonb_build_array(v_old -> k, v_new -> k) end), '{}') into v_changes
  from (select jsonb_object_keys(v_old || v_new) as k) keys
  where k not in ('id', 'intern_id', 'singleton', 'created_at', 'updated_at')
    and v_old -> k is distinct from v_new -> k;
  if tg_op = 'UPDATE' and v_changes = '{}' then return null; end if;
  insert into public.audit_log (actor, action, table_name, intern_id, date, changes, reason)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    case when tg_table_name = 'interns' then (v_row ->> 'id')::uuid else (v_row ->> 'intern_id')::uuid end,
    (v_row ->> 'date')::date, v_changes, nullif(current_setting('app.reason', true), '')
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['attendance_records', 'interns', 'directors', 'day_closures', 'settings'] loop
    execute format('create trigger audit after insert or update or delete on public.%I
      for each row execute function private.write_audit()', t);
  end loop;
end $$;

create function private.reject_audit_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '稽核紀錄只能新增，不可修改或刪除';
end $$;
create trigger append_only before update or delete or truncate on public.audit_log
  for each statement execute function private.reject_audit_change();
