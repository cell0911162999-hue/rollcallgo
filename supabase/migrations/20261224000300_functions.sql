-- 所有寫入的唯一入口。時間一律取資料庫 now()，不接受用戶端時間。

create function private.taipei_date(p_at timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (p_at at time zone 'Asia/Taipei')::date
$$;

create function private.is_internship_day(p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_date = any (makeup_days)
    or (p_date between start_date and end_date
        and extract(isodow from p_date) < 6
        and not p_date = any (holidays))
  from public.settings
$$;

create function private.require_director() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_director() then
    raise exception '只有人事主任可以執行這個操作' using errcode = '42501';
  end if;
end $$;

create function private.internship_days() returns date[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(d order by d), '{}') from (
    select g::date as d from public.settings, generate_series(start_date::timestamp, end_date::timestamp, '1 day') g
    union
    select unnest(makeup_days) from public.settings
  ) x where private.is_internship_day(d)
$$;

-- 最後一個實習日已過
create function private.has_ended(p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_date > max(d), false) from unnest(private.internship_days()) d
$$;

create function private.require_writable() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select archived_at is not null from public.settings) then
    raise exception '資料已封存，請先解除封存';
  end if;
end $$;

create function private.require_roster(p_intern_id uuid, p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.interns where id = p_intern_id
      and active_from <= p_date and (inactive_since is null or p_date < inactive_since)
  ) then raise exception '這位實習生當天不在點名名冊中'; end if;
  if not private.is_internship_day(p_date) then raise exception '% 不是實習日', p_date; end if;
end $$;

-- p_at 只供內部與測試指定；對外的 public_check_in 固定傳入 now()
create function private.check_in_at(p_intern_id uuid, p_request_id uuid, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := private.taipei_date(p_at);
  r public.attendance_records;
begin
  if p_request_id is null then raise exception '簽到資料格式不正確'; end if;
  -- 同一人的簽到依序處理，避免連點或重送同時通過檢查
  perform pg_advisory_xact_lock(hashtextextended(p_intern_id::text || v_date::text, 0));
  select * into r from public.attendance_records where intern_id = p_intern_id and date = v_date;
  -- 同一請求重送：回傳原結果
  if r.id = p_request_id then return jsonb_build_object('checked_in_at', r.check_in_at); end if;

  perform private.require_roster(p_intern_id, v_date);
  -- 每日一筆。訊息不透露既有紀錄是簽到、請假或缺席
  insert into public.attendance_records (id, intern_id, date, status, check_in_at, source)
  values (p_request_id, p_intern_id, v_date, 'present', p_at, 'self')
  on conflict do nothing
  returning * into r;
  if not found then raise exception '今日已有出勤紀錄，不需重複簽到。如有疑問請洽人事主任'; end if;
  delete from public.day_closures where date = v_date;
  return jsonb_build_object('checked_in_at', r.check_in_at);
end $$;

-- 免登入端 -------------------------------------------------------------------
-- 只授權 service_role，由 Edge Function 在檢查輸入與頻率後呼叫。
-- 回傳內容即為公開範圍，不得增加任何名冊或出勤欄位。

-- 獨立呼叫、獨立交易：若與簽到同一交易，簽到失敗時計數會一併還原
create function public.consume_rate_limit(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz := clock_timestamp() - make_interval(secs => p_seconds);
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  delete from private.rate_limits where (key = p_key and at <= v_since) or at < clock_timestamp() - interval '1 day';
  if (select count(*) from private.rate_limits where key = p_key) >= p_limit then return false; end if;
  insert into private.rate_limits (key) values (p_key);
  return true;
end $$;

create function public.public_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'environment', (select name from public.app_environment),
    'school_name', school_name, 'is_internship_day', private.is_internship_day(private.taipei_date(now())),
    'days', private.internship_days(), 'server_now', now()
  ) from public.settings
$$;

-- 主任停用姓名選單、封存或實習結束後，一律不提供任何姓名
create function private.public_interns_on(p_date date) returns setof public.interns
language sql stable security definer set search_path = '' as $$
  select i.* from public.interns i, public.settings s
  where s.roster_public and s.archived_at is null and not private.has_ended(p_date)
    and i.active_from <= p_date and (i.inactive_since is null or p_date < i.inactive_since)
$$;

create function public.public_classes() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct class_name from private.public_interns_on(private.taipei_date(now())) order by 1
$$;

create function public.public_interns(p_class_name text) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.name from private.public_interns_on(private.taipei_date(now())) i
  where i.class_name = p_class_name order by 2
$$;

create function public.public_check_in(p_intern_id uuid, p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_today date := private.taipei_date(now());
begin
  if private.has_ended(v_today) then raise exception '本次實習已結束'; end if;
  if not (select roster_public from public.settings) then
    raise exception '目前未開放自助簽到，請洽人事主任';
  end if;
  if not exists (select 1 from private.public_interns_on(v_today) i where i.id = p_intern_id) then
    raise exception '找不到這位實習生，請重新選擇或洽人事主任';
  end if;
  perform set_config('app.reason', '', true);
  return private.check_in_at(p_intern_id, p_request_id, now());
end $$;

-- 簽到後的心情與留言。以簽到時的請求編號為憑，只有當日剛完成簽到的裝置持有
create function private.join_today(p_request_id uuid) returns private.day_participation
language plpgsql security definer set search_path = '' as $$
declare r private.day_participation;
begin
  perform private.require_writable();
  if not exists (
    select 1 from public.attendance_records
    where id = p_request_id and check_in_at is not null and date = private.taipei_date(now())
  ) then raise exception '請先完成今日簽到'; end if;
  insert into private.day_participation (record_id) values (p_request_id) on conflict do nothing;
  -- 鎖定該列，連點或重送時依序處理
  select * into r from private.day_participation where record_id = p_request_id for update;
  return r;
end $$;

create function public.public_mood(p_request_id uuid, p_score integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_score is null or p_score not between 1 and 5 then raise exception '請選擇心情'; end if;
  if not (private.join_today(p_request_id)).mood then
    update private.day_participation set mood = true where record_id = p_request_id;
    insert into private.day_moods as m (date, score, responses) values (private.taipei_date(now()), p_score, 1)
    on conflict (date, score) do update set responses = m.responses + 1;
  end if;
  return '{"ok": true}';
end $$;

-- 送出後回傳當日留言；已留過言者不再新增，直接回傳
create function public.public_message(p_request_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.join_today(p_request_id)).message then
    update private.day_participation set message = true where record_id = p_request_id;
    insert into private.day_messages (date, body) values (private.taipei_date(now()), trim(p_body));
  end if;
  return (select coalesce(jsonb_agg(body order by id), '[]') from private.day_messages where date = private.taipei_date(now()));
exception when check_violation or not_null_violation then
  raise exception '留言請在 60 字以內，且不要包含電話、帳號或網址';
end $$;

-- 主任端 ---------------------------------------------------------------------

-- 今日心情平均與留言。未滿 3 人回覆時不提供平均，以免看出個人的選擇
create function public.day_pulse() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_date date := private.taipei_date(now());
begin
  perform private.require_director();
  return jsonb_build_object(
    'date', v_date,
    'responses', (select coalesce(sum(responses), 0) from private.day_moods where date = v_date),
    'average', (select round(sum(score * responses)::numeric / sum(responses), 1) from private.day_moods
                where date = v_date having sum(responses) >= 3),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', body) order by id), '[]')
                 from private.day_messages where date = v_date)
  );
end $$;

-- 稽核只記錄移除了一則留言，不保留內容
create function public.remove_message(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_date date;
begin
  perform private.require_director();
  perform private.require_writable();
  delete from private.day_messages where id = p_id returning date into v_date;
  if v_date is null then raise exception '這則留言已經移除'; end if;
  insert into public.audit_log (actor, action, table_name, date, changes)
  values (auth.uid(), 'delete', 'day_messages', v_date, '{}');
end $$;

-- 修改原因只接受固定選項，避免寫入病名等敏感資訊。須與前端 REASONS 一致
create function private.is_reason(p_status public.attendance_status, p_reason text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_reason = '其他行政原因' or p_reason = any (case p_status
    when 'present' then array['現場確認已到校', '手機或網路問題']
    when 'leave' then array['已完成請假手續', '已通知請假']
    when 'absent' then array['確認未到校', '無法確認到校']
    else array['登記錯誤'] end), false)
$$;

-- p_status 為 null 表示改回未簽到（刪除紀錄，稽核保留原內容）
create function public.set_attendance(p_intern_id uuid, p_date date, p_status public.attendance_status, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.require_writable();
  if not private.is_reason(p_status, p_reason) then raise exception '請選擇原因'; end if;
  if p_date > private.taipei_date(now()) and p_status is distinct from 'leave' then
    raise exception '未來日期只能登記請假';
  end if;
  perform private.require_roster(p_intern_id, p_date);
  perform set_config('app.reason', p_reason, true);
  delete from public.day_closures where date = p_date;
  if p_status is null then
    delete from public.attendance_records where intern_id = p_intern_id and date = p_date;
  else
    -- 原始簽到時間保留不動
    insert into public.attendance_records (intern_id, date, status, source)
    values (p_intern_id, p_date, p_status, 'manual')
    on conflict (intern_id, date) do update
      set status = excluded.status, source = 'manual', updated_at = now();
  end if;
end $$;

create function public.save_intern(p_class_name text, p_name text, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_director();
  perform private.require_writable();
  perform set_config('app.reason', '', true);
  if p_id is null then
    insert into public.interns (class_name, name, active_from)
    values (trim(p_class_name), trim(p_name), private.taipei_date(now())) returning id into v_id;
  else
    update public.interns set class_name = trim(p_class_name), name = trim(p_name) where id = p_id returning id into v_id;
    if v_id is null then raise exception '找不到這位實習生'; end if;
  end if;
  return v_id;
exception
  when unique_violation then raise exception '同班已有同名者。若是不同人，請在姓名後加註以便分辨';
  when check_violation or not_null_violation then raise exception '班級或姓名的格式不正確';
end $$;

-- 只讀取班級與姓名，其他鍵值一律忽略。已在名冊者略過；任一筆格式錯誤即整批還原
create function public.import_interns(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  perform private.require_director();
  perform private.require_writable();
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception '單次須匯入 1 至 500 筆';
  end if;
  perform set_config('app.reason', '名冊匯入', true);
  insert into public.interns (class_name, name, active_from)
  select trim(e ->> 'class_name'), trim(e ->> 'name'), private.taipei_date(now()) from jsonb_array_elements(p_rows) e
  on conflict (class_name, name) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
exception when check_violation or not_null_violation then
  raise exception '名冊中有班級或姓名的格式不正確';
end $$;

create function public.set_intern_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.require_writable();
  perform set_config('app.reason', '', true);
  update public.interns set inactive_since = case when p_active then null else private.taipei_date(now()) end
  where id = p_id;
  if not found then raise exception '找不到這位實習生'; end if;
end $$;

create function public.save_settings(
  p_school_name text, p_start_date date, p_end_date date, p_holidays date[], p_makeup_days date[]
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.require_writable();
  perform set_config('app.reason', '', true);
  update public.settings set
    school_name = trim(p_school_name), start_date = p_start_date, end_date = p_end_date,
    holidays = p_holidays, makeup_days = p_makeup_days
  where singleton;
exception when check_violation or not_null_violation then
  raise exception '設定內容不正確，請檢查日期';
end $$;

create function public.close_day(p_acknowledge boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := private.taipei_date(now());
  v_expected integer; v_missing integer;
begin
  perform private.require_director();
  perform private.require_writable();
  if not private.is_internship_day(v_date) then raise exception '今天不是實習日'; end if;
  if exists (select 1 from public.day_closures where date = v_date) then raise exception '今日已結案'; end if;
  select count(*), count(*) filter (where r.id is null)
  into v_expected, v_missing
  from public.interns i left join public.attendance_records r on r.intern_id = i.id and r.date = v_date
  where r.id is not null or (i.active_from <= v_date and (i.inactive_since is null or v_date < i.inactive_since));
  if v_expected = 0 then raise exception '今天沒有需要點名的實習生'; end if;
  if v_missing > 0 and p_acknowledge is not true then raise exception '請先確認仍有人未簽到'; end if;
  perform set_config('app.reason', '', true);
  insert into public.day_closures (date, closed_by, unresolved) values (v_date, auth.uid(), v_missing);
end $$;

-- 資料保存 -------------------------------------------------------------------
-- 沒有任何排程會自動刪除資料，保存期限由主任決定。

create function public.set_roster_public(p_value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.require_writable();
  perform set_config('app.reason', '', true);
  update public.settings set roster_public = p_value where singleton;
end $$;

-- 封存與解除封存都會停用姓名選單，需要時由主任另行開啟
create function public.set_archived(p_value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  if p_value and not private.has_ended(private.taipei_date(now())) then
    raise exception '實習結束後才能封存';
  end if;
  perform set_config('app.reason', '', true);
  update public.settings set roster_public = false, archived_at = case when p_value then now() end where singleton;
end $$;

-- 刪除名冊、出勤紀錄與結案，無法復原。稽核留下一筆彙總；既有稽核不含姓名
create function public.delete_internship_data(p_backup_confirmed boolean, p_confirmation text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_interns integer; v_records integer;
begin
  perform private.require_director();
  if (select archived_at is null from public.settings) then raise exception '請先封存，再刪除資料'; end if;
  if p_backup_confirmed is not true then raise exception '請先確認已匯出並保存報表'; end if;
  if p_confirmation is distinct from '確認刪除' then raise exception '請輸入「確認刪除」'; end if;
  perform set_config('app.purge', 'on', true);
  delete from public.day_closures where true;
  delete from private.day_moods where true;
  delete from private.day_messages where true;
  delete from public.attendance_records where true;
  get diagnostics v_records = row_count;
  delete from public.interns where true;
  get diagnostics v_interns = row_count;
  update public.settings set archived_at = null where singleton;
  perform set_config('app.purge', '', true);
  insert into public.audit_log (actor, action, table_name, changes)
  values (auth.uid(), 'purge', 'interns', jsonb_build_object('interns', v_interns, 'records', v_records));
end $$;

create function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

-- 執行權限：函式預設開放給所有人，全部收回後逐一授權 -------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_director() to authenticated;

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.set_attendance(uuid,date,public.attendance_status,text)',
    'public.save_intern(text,text,uuid)',
    'public.import_interns(jsonb)',
    'public.set_intern_active(uuid,boolean)',
    'public.save_settings(text,date,date,date[],date[])',
    'public.close_day(boolean)',
    'public.set_roster_public(boolean)',
    'public.set_archived(boolean)',
    'public.delete_internship_data(boolean,text)',
    'public.day_pulse()',
    'public.remove_message(uuid)',
    'public.server_now()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke execute on function
  public.consume_rate_limit(text, integer, integer), public.public_info(), public.public_classes(),
  public.public_interns(text),
  public.public_check_in(uuid, uuid), public.public_mood(uuid, integer), public.public_message(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.consume_rate_limit(text, integer, integer), public.public_info(), public.public_classes(),
  public.public_interns(text),
  public.public_check_in(uuid, uuid), public.public_mood(uuid, integer), public.public_message(uuid, text)
to service_role;

-- 即時同步；Realtime 仍會套用各表的 RLS
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.attendance_records, public.day_closures, public.interns, public.settings;
  end if;
end $$;
