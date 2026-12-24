-- RollCall GO! 資料表。
-- 測試與正式環境使用兩個獨立的 Supabase 專案，各自套用同一組 migration；
-- app_environment 標示這個資料庫屬於哪一邊，供前端核對。

create schema if not exists private;
revoke all on schema private from public;

create type public.attendance_status as enum ('present', 'late', 'leave', 'gps_issue');

create table public.app_environment (
  singleton boolean primary key default true check (singleton),
  -- 預設為 test；正式專案須由管理者明確改為 official
  name text not null default 'test' check (name in ('test', 'official'))
);
insert into public.app_environment default values;

create table public.settings (
  singleton boolean primary key default true check (singleton),
  school_name text not null check (length(trim(school_name)) between 1 and 100),
  start_date date not null,
  end_date date not null,
  holidays date[] not null default '{}',
  makeup_days date[] not null default '{}',
  opens_at time not null,
  on_time_until time not null,
  closes_at time not null,
  -- 不提供預設校園座標；未設定時所有簽到皆待主任確認
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  radius_m integer not null check (radius_m between 10 and 5000),
  max_accuracy_m integer not null check (max_accuracy_m between 5 and 5000),
  -- 主任已確認座標並完成實地測試；座標或範圍變更後自動失效
  location_confirmed boolean not null default false,
  check ((latitude is null) = (longitude is null)),
  check (max_accuracy_m <= radius_m),
  check (not location_confirmed or latitude is not null),
  check (start_date <= end_date),
  check (opens_at < on_time_until and on_time_until < closes_at),
  check (not holidays && makeup_days)
);
insert into public.settings (
  school_name, start_date, end_date, opens_at, on_time_until, closes_at,
  radius_m, max_accuracy_m
) values (
  '臺北市民族國小', '2027-03-15', '2027-04-02', '07:20', '07:50', '08:40', 150, 50
);

create table public.interns (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{2,20}$'),
  name text not null check (length(trim(name)) between 1 and 30),
  class_name text not null check (class_name ~ '^[1-6][0-9]{2}$'),
  university text not null default '' check (length(university) <= 100),
  -- 本人同意在免登入的簽到頁公開姓名與班級
  public_consent boolean not null default false,
  roster_since date not null,
  inactive_since date
);

-- 聯絡資料獨立成表，只有主任的 RLS 政策可讀
create table public.intern_contacts (
  intern_id uuid primary key references public.interns (id) on delete cascade,
  phone text check (phone ~ '^09[0-9]{8}$'),
  email text check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')
);

-- 人事主任帳號。只能由專案管理者在後台新增，沒有開放任何寫入途徑
create table public.directors (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.interns (id) on delete restrict,
  date date not null,
  status public.attendance_status not null,
  check_in_at timestamptz,
  -- 只保存距離與精確度，不保存原始座標
  distance_m integer check (distance_m >= 0),
  accuracy_m integer check (accuracy_m >= 0),
  verdict text check (verdict in ('verified', 'low_accuracy', 'boundary', 'out_of_range', 'not_configured',
                                  'denied', 'timeout', 'unavailable')),
  receipt_code text unique,
  -- 用戶端請求編號，網路中斷後重送時用來辨認同一次簽到
  request_id uuid,
  note text check (length(note) <= 200),
  unique (intern_id, date)
);
create index attendance_records_date_idx on public.attendance_records (date);

create table public.contact_logs (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.interns (id) on delete restrict,
  date date not null,
  at timestamptz not null default now(),
  result text not null check (result in ('waiting', 'no_answer', 'replied')),
  note text check (length(note) <= 200),
  contacted_by uuid references auth.users (id) on delete set null
);
create index contact_logs_date_idx on public.contact_logs (date);

-- 每日結案。修正該日出勤時會刪除（稽核保留），須重新結案
create table public.day_closures (
  date date primary key,
  closed_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  note text check (length(note) <= 200),
  unresolved integer not null check (unresolved >= 0)
);

-- 頻率限制計數；key 由後端函式以來源位址等資訊雜湊後傳入，不保存原始 IP
create table private.rate_limits (
  key text not null,
  at timestamptz not null default clock_timestamp()
);
create index rate_limits_idx on private.rate_limits (key, at);

-- actor 為 null 代表免登入簽到或後台操作。不設外鍵：帳號刪除後仍須保留是誰做的
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  table_name text not null,
  row_id text,
  intern_id uuid,
  old_data jsonb,
  new_data jsonb,
  reason text
);
create index audit_log_at_idx on public.audit_log (at desc);
