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

create function private.require_intern() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid := private.my_intern_id();
begin
  if v_id is null then
    raise exception '只有實習生可以執行這個操作' using errcode = '42501';
  end if;
  return v_id;
end $$;

create function private.require_roster(p_intern_id uuid, p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.interns where id = p_intern_id
      and roster_since <= p_date and (inactive_since is null or p_date < inactive_since)
  ) then raise exception '這位實習生當天不在點名名冊中'; end if;
  if not private.is_internship_day(p_date) then raise exception '% 不是實習日', p_date; end if;
end $$;

-- 回報的定位由用戶端提供，可能被偽造；結果僅供參考，不是到場證明
create function private.distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns integer language sql immutable set search_path = '' as $$
  select round(2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))))::integer
$$;

-- p_at 只供內部與測試指定；對外的 check_in 固定傳入 now()
create function private.check_in_at(
  p_intern_id uuid, p_latitude double precision, p_longitude double precision,
  p_accuracy_m double precision, p_at timestamptz
) returns public.attendance_records
language plpgsql security definer set search_path = '' as $$
declare
  s public.settings;
  v_date date := private.taipei_date(p_at);
  v_time time := (p_at at time zone 'Asia/Taipei')::time;
  v_distance integer;
  v_accuracy integer;
  v_problem text;
  v_record public.attendance_records;
begin
  select * into strict s from public.settings;
  perform private.require_roster(p_intern_id, v_date);
  if v_time < s.opens_at then raise exception '% 才開放簽到', to_char(s.opens_at, 'HH24:MI'); end if;
  if v_time > s.closes_at then raise exception '今日簽到已截止，請洽人事主任'; end if;

  if p_latitude is null or p_longitude is null or p_accuracy_m is null then
    v_problem := '未取得定位權限，無法判斷位置';
  elsif not (p_latitude between -90 and 90 and p_longitude between -180 and 180
             and p_accuracy_m between 0 and 1000000) then
    raise exception '定位資料格式不正確';
  else
    v_distance := private.distance_m(s.latitude, s.longitude, p_latitude, p_longitude);
    v_accuracy := ceil(p_accuracy_m)::integer;
    if v_accuracy > s.max_accuracy_m then
      v_problem := format('精確度 ±%s 公尺，超過上限 %s 公尺', v_accuracy, s.max_accuracy_m);
    elsif v_distance > s.radius_m then
      v_problem := format('距離學校 %s 公尺，超過範圍 %s 公尺', v_distance, s.radius_m);
    end if;
  end if;

  insert into public.attendance_records (intern_id, date, status, check_in_at, distance_m, accuracy_m, note)
  values (
    p_intern_id, v_date,
    (case when v_problem is not null then 'gps_issue'
          when v_time > s.on_time_until then 'late' else 'present' end)::public.attendance_status,
    p_at, v_distance, v_accuracy, v_problem
  )
  on conflict (intern_id, date) do nothing
  returning * into v_record;
  if v_record.id is null then raise exception '今日已有出勤紀錄'; end if;
  return v_record;
end $$;

create function public.check_in(
  p_latitude double precision default null, p_longitude double precision default null,
  p_accuracy_m double precision default null
) returns public.attendance_records
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.reason', '', true);
  return private.check_in_at(private.require_intern(), p_latitude, p_longitude, p_accuracy_m, now());
end $$;

-- p_status 為 null 表示改回未簽到（刪除紀錄，稽核保留原內容）
create function private.apply_status(p_intern_id uuid, p_date date, p_status public.attendance_status, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(length(trim(p_reason)), 0) not between 1 and 200 then raise exception '請填寫 200 字以內的原因'; end if;
  if p_status = 'gps_issue' then raise exception '定位異常只能由系統判定'; end if;
  if p_date > private.taipei_date(now()) and p_status is distinct from 'leave' then
    raise exception '未來日期只能登記請假';
  end if;
  perform private.require_roster(p_intern_id, p_date);
  perform set_config('app.reason', trim(p_reason), true);
  if p_status is null then
    delete from public.attendance_records where intern_id = p_intern_id and date = p_date;
  else
    -- 原始簽到時間與定位數據保留不動
    insert into public.attendance_records (intern_id, date, status, note)
    values (p_intern_id, p_date, p_status, trim(p_reason))
    on conflict (intern_id, date) do update set status = excluded.status, note = excluded.note;
  end if;
end $$;

create function public.set_attendance(p_intern_id uuid, p_date date, p_status public.attendance_status, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.apply_status(p_intern_id, p_date, p_status, p_reason);
end $$;

create function public.submit_correction(p_date date, p_status public.attendance_status, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_intern uuid := private.require_intern(); v_id uuid;
begin
  if p_date > private.taipei_date(now()) then raise exception '不可申請更正未來的日期'; end if;
  perform private.require_roster(v_intern, p_date);
  perform set_config('app.reason', '', true);
  insert into public.correction_requests (intern_id, date, requested_status, reason)
  values (v_intern, p_date, p_status, trim(p_reason)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception '這一天已有待審核的申請';
end $$;

create function public.review_correction(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.correction_requests;
begin
  perform private.require_director();
  if p_approve is null then raise exception '請選擇核准或退回'; end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then raise exception '退回時請填寫原因'; end if;
  select * into r from public.correction_requests where id = p_id for update;
  if r.id is null then raise exception '找不到這件申請'; end if;
  if r.state <> 'pending' then raise exception '這件申請已經審核過'; end if;
  perform set_config('app.reason', coalesce(trim(p_note), ''), true);
  update public.correction_requests set
    state = (case when p_approve then 'approved' else 'rejected' end)::public.correction_state,
    reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(p_note), '')
  where id = p_id;
  if p_approve then
    perform private.apply_status(r.intern_id, r.date, r.requested_status, left('更正申請：' || r.reason, 200));
  end if;
end $$;

create function private.upsert_intern(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_id is null then
    insert into public.interns (code, name, class_name, university, roster_since)
    values (upper(trim(p ->> 'code')), trim(p ->> 'name'), trim(p ->> 'class_name'),
            coalesce(trim(p ->> 'university'), ''), private.taipei_date(now()))
    returning id into v_id;
  else
    update public.interns set
      code = upper(trim(p ->> 'code')), name = trim(p ->> 'name'),
      class_name = trim(p ->> 'class_name'), university = coalesce(trim(p ->> 'university'), '')
    where id = p_id returning id into v_id;
    if v_id is null then raise exception '找不到這位實習生'; end if;
  end if;
  insert into public.intern_contacts (intern_id, phone, email)
  values (v_id, nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'email'), ''))
  on conflict (intern_id) do update set phone = excluded.phone, email = excluded.email;
  return v_id;
exception
  when unique_violation then raise exception '實習編號 % 已存在', p ->> 'code';
  when check_violation or not_null_violation then raise exception '實習編號 % 的資料格式不正確', coalesce(p ->> 'code', '（空白）');
end $$;

create function public.save_intern(p_intern jsonb, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform set_config('app.reason', '', true);
  return private.upsert_intern(p_id, p_intern);
end $$;

-- 任一筆失敗即整批還原
create function public.import_interns(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_id uuid; v_codes integer;
begin
  perform private.require_director();
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception '單次須匯入 1 至 500 筆';
  end if;
  select count(distinct upper(trim(e ->> 'code'))) into v_codes from jsonb_array_elements(p_rows) e;
  if v_codes <> jsonb_array_length(p_rows) then raise exception '名冊中有重複或空白的實習編號'; end if;
  perform set_config('app.reason', '名冊匯入', true);
  for v_row in select * from jsonb_array_elements(p_rows) loop
    select id into v_id from public.interns where code = upper(trim(v_row ->> 'code'));
    perform private.upsert_intern(v_id, v_row);
  end loop;
  return v_codes;
end $$;

create function public.set_intern_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform set_config('app.reason', '', true);
  update public.interns set inactive_since = case when p_active then null else private.taipei_date(now()) end
  where id = p_id;
  if not found then raise exception '找不到這位實習生'; end if;
end $$;

create function public.save_settings(
  p_school_name text, p_start_date date, p_end_date date, p_holidays date[], p_makeup_days date[],
  p_opens_at time, p_on_time_until time, p_closes_at time,
  p_latitude double precision, p_longitude double precision, p_radius_m integer, p_max_accuracy_m integer
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform set_config('app.reason', '', true);
  update public.settings set
    school_name = trim(p_school_name), start_date = p_start_date, end_date = p_end_date,
    holidays = p_holidays, makeup_days = p_makeup_days,
    opens_at = p_opens_at, on_time_until = p_on_time_until, closes_at = p_closes_at,
    latitude = p_latitude, longitude = p_longitude, radius_m = p_radius_m, max_accuracy_m = p_max_accuracy_m
  where singleton;
exception when check_violation or not_null_violation then
  raise exception '設定內容不正確，請檢查日期、時段與定位範圍';
end $$;

create function public.log_contact(p_intern_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  insert into public.contact_logs (intern_id, date, contacted_by)
  values (p_intern_id, private.taipei_date(now()), auth.uid());
end $$;

create function public.server_now() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

-- 執行權限：函式預設開放給所有人，全部收回後逐一授權 -------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_director(), private.my_intern_id() to authenticated;

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.check_in(double precision,double precision,double precision)',
    'public.set_attendance(uuid,date,public.attendance_status,text)',
    'public.submit_correction(date,public.attendance_status,text)',
    'public.review_correction(uuid,boolean,text)',
    'public.save_intern(jsonb,uuid)',
    'public.import_interns(jsonb)',
    'public.set_intern_active(uuid,boolean)',
    'public.save_settings(text,date,date,date[],date[],time,time,time,double precision,double precision,integer,integer)',
    'public.log_contact(uuid)',
    'public.server_now()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- 即時同步；Realtime 仍會套用各表的 RLS
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.attendance_records, public.correction_requests;
  end if;
end $$;
