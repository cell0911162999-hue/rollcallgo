-- 主任以「綁定的裝置＋6 碼」進入後台，不輸入 email。
--   1. 啟用碼（一次性，24 小時有效）對應到一位主任，用來綁定裝置並設定 6 碼。
--   2. 裝置保存 256 位元隨機憑證。6 碼只有搭配這個憑證才有效，因此無法從其他裝置猜測。
--   3. 驗證通過後由 Edge Function 換發 Supabase 登入狀態，RLS 與稽核仍以各自的帳號判斷。
-- 資料庫只保存雜湊，不保存啟用碼、裝置憑證或 6 碼。

alter table public.directors
  add column id uuid not null default gen_random_uuid(),
  -- 職稱，不是姓名
  add column title text not null default '主任' check (length(title) between 1 and 20 and title = trim(title) and title !~ '@|[0-9]{4}');
alter table public.directors drop constraint directors_pkey;
alter table public.directors drop constraint directors_user_id_fkey;
alter table public.directors
  add primary key (id),
  add constraint directors_title_key unique (title),
  add constraint directors_user_id_key unique (user_id),
  -- 第一次啟用時才建立對應的帳號
  alter column user_id drop not null,
  add constraint directors_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null;

create table private.director_activations (
  director_id uuid primary key references public.directors (id) on delete cascade,
  hash bytea not null,
  expires_at timestamptz not null
);
create table private.director_devices (
  token_hash bytea primary key,
  director_id uuid not null references public.directors (id) on delete cascade,
  -- 6 碼與裝置憑證一起雜湊；只取得資料庫內容無法反推
  pin_hash bytea not null,
  failures integer not null default 0
);
create index director_devices_director_idx on private.director_devices (director_id);

-- 除了是主任，登入狀態也必須仍然存在。停用裝置時會刪除登入狀態，已開啟的畫面立即失效
create or replace function private.is_director() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.directors where user_id = (select auth.uid()))
    and exists (select 1 from auth.sessions
      where id = ((select auth.jwt()) ->> 'session_id')::uuid and user_id = (select auth.uid()))
$$;

-- 職稱與姓名相同，只記錄有變更，避免有人填入姓名
create or replace function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_changes jsonb;
begin
  -- 整批刪除實習資料時只留一筆彙總，不逐筆複製被刪除的內容
  if current_setting('app.purge', true) = 'on' then return null; end if;
  select coalesce(jsonb_object_agg(k, case when k in ('name', 'title') then '"已變更"'::jsonb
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

create function private.hash(p_text text) returns bytea
language sql immutable set search_path = '' as $$ select sha256(convert_to(p_text, 'UTF8')) $$;

create function private.log_director(p_actor uuid, p_action text, p_director_id uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, action, table_name, changes)
  values (p_actor, p_action, 'director_devices', jsonb_build_object('director', p_director_id))
$$;

-- 產生啟用碼，舊的隨即失效。專案管理者可在 SQL Editor 直接執行，用於第一位主任或全部裝置遺失時。
-- 32 個不易混淆的字元取 8 碼，共 40 位元；亂數來自 gen_random_uuid 的安全亂數來源
create function private.issue_activation(p_director_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_bytes bytea := sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  v_code text := '';
begin
  for i in 0..7 loop
    v_code := v_code || substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(v_bytes, i) & 31) + 1, 1);
  end loop;
  insert into private.director_activations (director_id, hash, expires_at)
  values (p_director_id, private.hash(v_code), now() + interval '24 hours')
  on conflict (director_id) do update set hash = excluded.hash, expires_at = excluded.expires_at;
  perform private.log_director(auth.uid(), 'issue', p_director_id);
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5);
end $$;

-- 太容易猜到的 6 碼不接受。須與前端 validatePin 一致
create function private.is_pin(p_pin text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_pin ~ '^[0-9]{6}$' and p_pin !~ '^(.)\1{5}$'
    and position(p_pin in '01234567890') = 0 and position(p_pin in '09876543210') = 0, false)
$$;

-- 免登入端：只由 Edge Function 呼叫 --------------------------------------------

-- 綁定裝置。主任還沒有帳號時回傳 {"needs_user": true}，由 Edge Function 建立後帶著 p_user_id 再呼叫。
-- 以同一憑證重送時回傳原結果，回應遺失也不會浪費啟用碼
create function public.public_activate(p_code text, p_token text, p_pin text, p_user_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_director public.directors;
  v_hash bytea := private.hash(p_token);
begin
  if p_token is null or length(p_token) < 40 then raise exception '啟用資料格式不正確'; end if;
  if not private.is_pin(p_pin) then raise exception '請設定 6 位數字，且不要使用連號或相同數字'; end if;
  select d.* into v_director from private.director_devices x join public.directors d on d.id = x.director_id
  where x.token_hash = v_hash and x.pin_hash = private.hash(p_token || p_pin);
  if not found then
    select d.* into v_director from private.director_activations a join public.directors d on d.id = a.director_id
    where a.hash = private.hash(regexp_replace(upper(p_code), '[^0-9A-Z]', '', 'g')) and a.expires_at > now()
    for update;
    if not found then raise exception '啟用碼不正確或已過期'; end if;
    if v_director.user_id is null then
      if p_user_id is null then return '{"needs_user": true}'; end if;
      update public.directors set user_id = p_user_id where id = v_director.id returning * into v_director;
    end if;
    delete from private.director_activations where director_id = v_director.id;
    insert into private.director_devices (token_hash, director_id, pin_hash)
    values (v_hash, v_director.id, private.hash(p_token || p_pin));
    perform private.log_director(v_director.user_id, 'activate', v_director.id);
  end if;
  return (select jsonb_build_object('email', email) from auth.users where id = v_director.user_id);
end $$;

-- 不以例外回報錯誤：例外會還原交易，失敗次數就不會累計
create function public.public_director_sign_in(p_token text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_device private.director_devices;
  v_user uuid;
begin
  select * into v_device from private.director_devices where token_hash = private.hash(p_token) for update;
  if not found then return '{"revoked": true}'; end if;
  select user_id into v_user from public.directors where id = v_device.director_id;
  if v_device.pin_hash = private.hash(p_token || p_pin) then
    update private.director_devices set failures = 0 where token_hash = v_device.token_hash;
    return (select jsonb_build_object('email', email) from auth.users where id = v_user);
  end if;
  if v_device.failures >= 4 then
    delete from private.director_devices where token_hash = v_device.token_hash;
    perform private.log_director(v_user, 'lock', v_device.director_id);
    return '{"revoked": true}';
  end if;
  update private.director_devices set failures = failures + 1 where token_hash = v_device.token_hash;
  return jsonb_build_object('remaining', 4 - v_device.failures);
end $$;

-- 主任端：三位主任權限相同，可互相產生啟用碼與停用裝置 ---------------------------

create function public.list_directors() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_director();
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'user_id', d.user_id, 'title', d.title, 'self', d.user_id is not distinct from auth.uid(),
    'devices', (select count(*) from private.director_devices x where x.director_id = d.id)
  ) order by d.title), '[]') from public.directors d);
end $$;

create function public.issue_activation(p_director_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  if not exists (select 1 from public.directors where id = p_director_id) then raise exception '找不到這位主任'; end if;
  return private.issue_activation(p_director_id);
end $$;

create function public.rename_director(p_director_id uuid, p_title text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform set_config('app.reason', '', true);
  update public.directors set title = trim(p_title) where id = p_director_id;
  if not found then raise exception '找不到這位主任'; end if;
exception
  when unique_violation then raise exception '已有相同的職稱';
  when check_violation or not_null_violation then raise exception '職稱請在 20 字以內，且不要包含電話或帳號';
end $$;

create function public.revoke_devices(p_director_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
  perform private.require_director();
  delete from private.director_devices where director_id = p_director_id;
  delete from private.director_activations where director_id = p_director_id;
  delete from auth.sessions where user_id = (select user_id from public.directors where id = p_director_id);
  perform private.log_director(v_actor, 'revoke', p_director_id);
end $$;

-- 授權 -----------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated, service_role;
grant execute on function private.is_director() to authenticated;
revoke execute on function
  public.public_activate(text, text, text, uuid), public.public_director_sign_in(text, text),
  public.list_directors(), public.issue_activation(uuid), public.rename_director(uuid, text), public.revoke_devices(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.public_activate(text, text, text, uuid), public.public_director_sign_in(text, text) to service_role;
grant execute on function
  public.list_directors(), public.issue_activation(uuid), public.rename_director(uuid, text), public.revoke_devices(uuid)
to authenticated;

insert into public.directors (title) values ('主任一'), ('主任二'), ('主任三');
