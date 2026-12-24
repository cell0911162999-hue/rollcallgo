-- RollCall GO! 資料表。
-- 測試與正式環境使用兩個獨立的 Supabase 專案，各自套用同一組 migration；
-- app_environment 標示這個資料庫屬於哪一邊，供前端核對。

create schema if not exists private;
revoke all on schema private from public;

create type public.app_role as enum ('intern', 'director');
create type public.attendance_status as enum ('present', 'late', 'leave', 'gps_issue');
create type public.correction_state as enum ('pending', 'approved', 'rejected');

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
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_m integer not null check (radius_m between 10 and 5000),
  max_accuracy_m integer not null check (max_accuracy_m between 5 and 5000),
  check (start_date <= end_date),
  check (opens_at < on_time_until and on_time_until < closes_at),
  check (not holidays && makeup_days)
);
-- 座標為示意值，正式使用前須由主任在設定中更新
insert into public.settings (
  school_name, start_date, end_date, opens_at, on_time_until, closes_at,
  latitude, longitude, radius_m, max_accuracy_m
) values (
  '臺北市民族國小', '2027-03-15', '2027-04-02', '07:20', '07:50', '08:40', 25.05, 121.55, 150, 100
);

create table public.interns (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{2,20}$'),
  name text not null check (length(trim(name)) between 1 and 30),
  class_name text not null check (class_name ~ '^[1-6][0-9]{2}$'),
  university text not null default '' check (length(university) <= 100),
  roster_since date not null,
  inactive_since date
);

-- 聯絡資料獨立成表，只有主任的 RLS 政策可讀
create table public.intern_contacts (
  intern_id uuid primary key references public.interns (id) on delete cascade,
  phone text check (phone ~ '^09[0-9]{8}$'),
  email text check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')
);

-- 角色只能由管理者設定，沒有任何開放給使用者的寫入途徑
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null,
  intern_id uuid unique references public.interns (id) on delete restrict,
  check ((role = 'intern') = (intern_id is not null))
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
  note text check (length(note) <= 200),
  unique (intern_id, date)
);
create index attendance_records_date_idx on public.attendance_records (date);

create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.interns (id) on delete restrict,
  date date not null,
  requested_status public.attendance_status not null check (requested_status <> 'gps_issue'),
  reason text not null check (length(trim(reason)) between 1 and 200),
  state public.correction_state not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (length(review_note) <= 200)
);
-- 同一人同一天只能有一件待審
create unique index correction_one_pending_idx
  on public.correction_requests (intern_id, date) where state = 'pending';

create table public.contact_logs (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.interns (id) on delete restrict,
  date date not null,
  at timestamptz not null default now(),
  contacted_by uuid references auth.users (id) on delete set null
);
create index contact_logs_date_idx on public.contact_logs (date);

-- actor 不設外鍵：帳號刪除後仍須保留是誰做的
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
