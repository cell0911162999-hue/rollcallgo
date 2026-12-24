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

-- 規則須與 src/domain/geofence.ts 一致。誤差圈跨越圍欄時無法判斷內外，歸為 boundary
create function private.location_verdict(p_distance integer, p_accuracy integer, s public.settings) returns text
language sql immutable set search_path = '' as $$
  select case
    when s.latitude is null then 'not_configured'
    when p_accuracy > s.max_accuracy_m then 'low_accuracy'
    when p_distance - p_accuracy > s.radius_m then 'out_of_range'
    when p_distance + p_accuracy > s.radius_m then 'boundary'
    else 'verified'
  end
$$;

-- 8 碼，排除易混淆字元；只供查對，不作為驗證依據
create function private.new_receipt_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(case when i = 5 then '-' else '' end
    || substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + floor(random() * 30)::integer, 1), '' order by i)
  from generate_series(1, 8) i
$$;

create function private.check_in_receipt(r public.attendance_records) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('kind', 'recorded', 'receipt', jsonb_build_object(
    'code', r.receipt_code, 'status', r.status, 'checked_in_at', r.check_in_at))
$$;

-- p_failure 為裝置回報的失敗原因；提供時忽略座標。
-- p_at 只供內部與測試指定；對外的 public_check_in 固定傳入 now()
create function private.check_in_at(
  p_intern_id uuid, p_request_id uuid, p_latitude double precision, p_longitude double precision,
  p_accuracy_m double precision, p_failure text, p_accept_review boolean, p_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.settings;
  v_date date := private.taipei_date(p_at);
  v_time time := (p_at at time zone 'Asia/Taipei')::time;
  v_distance integer;
  v_accuracy integer;
  v_verdict text;
  v_old public.attendance_records;
  v_new public.attendance_records;
begin
  if p_request_id is null then raise exception '簽到資料格式不正確'; end if;
  -- 同一人的簽到依序處理，避免連點或重送同時通過檢查
  perform pg_advisory_xact_lock(hashtextextended(p_intern_id::text || v_date::text, 0));
  select * into v_old from public.attendance_records where intern_id = p_intern_id and date = v_date;
  -- 同一請求重送：回傳原結果，即使簽到時段已過
  if v_old.request_id = p_request_id then return private.check_in_receipt(v_old); end if;

  select * into strict s from public.settings;
  perform private.require_roster(p_intern_id, v_date);
  if v_time < s.opens_at then raise exception '% 才開放簽到', to_char(s.opens_at, 'HH24:MI'); end if;
  if v_time > s.closes_at then raise exception '今日簽到已截止，請洽人事主任'; end if;

  if p_failure is not null then
    if p_failure not in ('denied', 'timeout', 'unavailable') then raise exception '定位資料格式不正確'; end if;
    v_verdict := p_failure;
  else
    if (p_latitude between -90 and 90 and p_longitude between -180 and 180
        and p_accuracy_m between 0 and 999999) is not true then
      raise exception '定位資料格式不正確';
    end if;
    if s.latitude is not null then
      v_distance := private.distance_m(s.latitude, s.longitude, p_latitude, p_longitude);
      v_accuracy := ceil(p_accuracy_m)::integer;
    end if;
    v_verdict := private.location_verdict(v_distance, v_accuracy, s);
  end if;

  -- 每日一筆。唯一例外：定位異常可由一次定位正常的簽到取代，原內容由稽核保留
  if v_old.id is not null and not (v_old.status = 'gps_issue' and v_verdict = 'verified') then
    raise exception '今日已有出勤紀錄，不需重複簽到。若先前定位異常，請在校內重新簽到，或洽人事主任';
  end if;
  if v_verdict <> 'verified' and p_accept_review is not true then
    return jsonb_build_object('kind', 'needs_review', 'verdict', v_verdict);
  end if;

  insert into public.attendance_records
    (intern_id, date, status, check_in_at, distance_m, accuracy_m, verdict, receipt_code, request_id)
  values (
    p_intern_id, v_date,
    (case when v_verdict <> 'verified' then 'gps_issue'
          when v_time > s.on_time_until then 'late' else 'present' end)::public.attendance_status,
    p_at, v_distance, v_accuracy, v_verdict, private.new_receipt_code(), p_request_id
  )
  on conflict (intern_id, date) do update set
    status = excluded.status, check_in_at = excluded.check_in_at, distance_m = excluded.distance_m,
    accuracy_m = excluded.accuracy_m, verdict = excluded.verdict, receipt_code = excluded.receipt_code,
    request_id = excluded.request_id, note = null
  returning * into v_new;
  return private.check_in_receipt(v_new);
end $$;

-- 免登入端 -------------------------------------------------------------------
-- 只授權 service_role，由 Edge Function 在檢查輸入與頻率後呼叫。
-- 回傳內容即為公開範圍，不得增加聯絡、定位或出勤欄位。

-- 獨立呼叫、獨立交易：若與簽到同一交易，簽到失敗時計數會一併還原
create function public.consume_rate_limit(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_since timestamptz := clock_timestamp() - make_interval(secs => p_seconds);
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  delete from private.rate_limits where key = p_key and at <= v_since;
  if (select count(*) from private.rate_limits where key = p_key) >= p_limit then return false; end if;
  insert into private.rate_limits (key) values (p_key);
  return true;
end $$;

create function private.internship_days() returns date[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(d order by d), '{}') from (
    select g::date as d from public.settings, generate_series(start_date::timestamp, end_date::timestamp, '1 day') g
    union
    select unnest(makeup_days) from public.settings
  ) x where private.is_internship_day(d)
$$;

create function public.public_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'school_name', school_name, 'is_internship_day', private.is_internship_day(private.taipei_date(now())),
    'opens_at', opens_at, 'on_time_until', on_time_until, 'closes_at', closes_at,
    'days', private.internship_days(), 'server_now', now()
  ) from public.settings
$$;

create function private.public_interns_on(p_date date) returns setof public.interns
language sql stable security definer set search_path = '' as $$
  select * from public.interns
  where public_consent and roster_since <= p_date and (inactive_since is null or p_date < inactive_since)
$$;

create function public.public_classes() returns setof text
language sql stable security definer set search_path = '' as $$
  select distinct class_name from private.public_interns_on(private.taipei_date(now())) order by 1
$$;

-- 同班同名時才附上實習編號
create function public.public_interns(p_class_name text) returns table (id uuid, label text)
language sql stable security definer set search_path = '' as $$
  select i.id, case when count(*) over (partition by i.name) > 1 then i.name || '（' || i.code || '）' else i.name end
  from private.public_interns_on(private.taipei_date(now())) i
  where i.class_name = p_class_name order by 2
$$;

create function public.public_check_in(
  p_intern_id uuid, p_request_id uuid, p_latitude double precision, p_longitude double precision,
  p_accuracy_m double precision, p_failure text, p_accept_review boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.public_interns_on(private.taipei_date(now())) i where i.id = p_intern_id) then
    raise exception '找不到這位實習生，請重新選擇或洽人事主任';
  end if;
  perform set_config('app.reason', '免登入簽到', true);
  return private.check_in_at(
    p_intern_id, p_request_id, p_latitude, p_longitude, p_accuracy_m, p_failure, p_accept_review, now());
end $$;

-- 主任端 ---------------------------------------------------------------------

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
  -- 結案後修正：重新開啟該日
  delete from public.day_closures where date = p_date;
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

-- 未提供的欄位在更新時保留原值
create function private.upsert_intern(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_id is null then
    insert into public.interns (code, name, class_name, university, public_consent, roster_since)
    values (upper(trim(p ->> 'code')), trim(p ->> 'name'), trim(p ->> 'class_name'),
            coalesce(trim(p ->> 'university'), ''), coalesce((p ->> 'public_consent')::boolean, false),
            private.taipei_date(now()))
    returning id into v_id;
  else
    update public.interns set
      code = upper(trim(p ->> 'code')), name = trim(p ->> 'name'),
      class_name = trim(p ->> 'class_name'),
      university = coalesce(trim(p ->> 'university'), university),
      public_consent = coalesce((p ->> 'public_consent')::boolean, public_consent)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception '找不到這位實習生'; end if;
  end if;
  insert into public.intern_contacts (intern_id, phone, email)
  values (v_id, nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'email'), ''))
  on conflict (intern_id) do update set
    phone = case when p ? 'phone' then excluded.phone else intern_contacts.phone end,
    email = case when p ? 'email' then excluded.email else intern_contacts.email end;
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
  p_latitude double precision, p_longitude double precision, p_radius_m integer, p_max_accuracy_m integer,
  p_location_confirmed boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform set_config('app.reason', '', true);
  update public.settings set
    school_name = trim(p_school_name), start_date = p_start_date, end_date = p_end_date,
    holidays = p_holidays, makeup_days = p_makeup_days,
    opens_at = p_opens_at, on_time_until = p_on_time_until, closes_at = p_closes_at,
    latitude = p_latitude, longitude = p_longitude, radius_m = p_radius_m, max_accuracy_m = p_max_accuracy_m,
    -- 座標或範圍有變更時，先前的實地確認失效，須儲存後重新測試
    location_confirmed = p_location_confirmed
      and (latitude, longitude, radius_m, max_accuracy_m)
        is not distinct from (p_latitude, p_longitude, p_radius_m, p_max_accuracy_m)
  where singleton;
exception when check_violation or not_null_violation then
  raise exception '設定內容不正確，請檢查日期、時段與定位範圍';
end $$;

create function public.log_contact(p_intern_id uuid, p_result text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  insert into public.contact_logs (intern_id, date, result, note, contacted_by)
  values (p_intern_id, private.taipei_date(now()), p_result, nullif(trim(p_note), ''), auth.uid());
exception when check_violation or not_null_violation then
  raise exception '聯繫結果或備註格式不正確';
end $$;

create function private.close_day_at(p_note text, p_acknowledge boolean, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_date date := private.taipei_date(p_at);
  v_note text := nullif(trim(p_note), '');
  v_expected integer; v_missing integer; v_review integer; v_closes time;
begin
  if not private.is_internship_day(v_date) then raise exception '今天不是實習日'; end if;
  if exists (select 1 from public.day_closures where date = v_date) then raise exception '今日已結案'; end if;
  select count(*), count(*) filter (where r.id is null), count(*) filter (where r.status = 'gps_issue')
  into v_expected, v_missing, v_review
  from public.interns i left join public.attendance_records r on r.intern_id = i.id and r.date = v_date
  where r.id is not null or (i.roster_since <= v_date and (i.inactive_since is null or v_date < i.inactive_since));
  if v_expected = 0 then raise exception '今天沒有需要點名的實習生'; end if;
  if v_missing + v_review > 0 then
    select closes_at into v_closes from public.settings;
    if (p_at at time zone 'Asia/Taipei')::time <= v_closes then
      raise exception '% 停止簽到後才能結案', to_char(v_closes, 'HH24:MI');
    end if;
    if p_acknowledge is not true then raise exception '請先確認尚未處理的出勤異常'; end if;
    if v_note is null then raise exception '仍有未處理異常，請填寫備註說明'; end if;
  end if;
  if length(v_note) > 200 then raise exception '備註請控制在 200 字以內'; end if;
  perform set_config('app.reason', coalesce(v_note, ''), true);
  insert into public.day_closures (date, closed_at, closed_by, note, unresolved)
  values (v_date, p_at, auth.uid(), v_note, v_missing + v_review);
end $$;

create function public.close_day(p_note text, p_acknowledge boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.close_day_at(p_note, p_acknowledge, now());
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
    'public.save_intern(jsonb,uuid)',
    'public.import_interns(jsonb)',
    'public.set_intern_active(uuid,boolean)',
    'public.save_settings(text,date,date,date[],date[],time,time,time,double precision,double precision,integer,integer,boolean)',
    'public.log_contact(uuid,text,text)',
    'public.close_day(text,boolean)',
    'public.server_now()'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke execute on function
  public.consume_rate_limit(text, integer, integer), public.public_info(), public.public_classes(),
  public.public_interns(text),
  public.public_check_in(uuid, uuid, double precision, double precision, double precision, text, boolean)
from public, anon, authenticated;
grant execute on function
  public.consume_rate_limit(text, integer, integer), public.public_info(), public.public_classes(),
  public.public_interns(text),
  public.public_check_in(uuid, uuid, double precision, double precision, double precision, text, boolean)
to service_role;

-- 即時同步；Realtime 仍會套用各表的 RLS
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.attendance_records, public.day_closures;
  end if;
end $$;
