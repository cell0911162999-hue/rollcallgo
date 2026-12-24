-- RollCall GO! 資料表。
-- 資料最小化：只保存姓名、實習班級與必要出勤紀錄，不得新增聯絡方式、學號、學校、
-- 定位、裝置資訊或自由填寫的備註欄位。
-- 測試與正式環境使用兩個獨立的 Supabase 專案，各自套用同一組 migration；
-- app_environment 標示這個資料庫屬於哪一邊，供前端核對。

create schema if not exists private;
revoke all on schema private from public;

create type public.attendance_status as enum ('present', 'leave', 'absent');
create type public.record_source as enum ('self', 'manual');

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
  -- 簽到頁是否提供姓名選單。預設關閉，取得本人同意後才由主任開啟
  roster_public boolean not null default false,
  -- 封存後出勤、名冊與設定皆為唯讀
  archived_at timestamptz,
  check (start_date <= end_date),
  check (not holidays && makeup_days),
  check (archived_at is null or not roster_public)
);
insert into public.settings (school_name, start_date, end_date)
values ('臺北市民族國小', '2027-03-15', '2027-04-02');

create table public.interns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 30 and name !~ '@|[0-9]{4}'),
  class_name text not null check (class_name ~ '^[1-6][0-9]{2}$'),
  -- 啟用狀態以起訖日表示，過去日期的應到人數才會正確
  active_from date not null,
  inactive_since date,
  unique (class_name, name)
);

-- 人事主任帳號。只能由專案管理者在後台新增，沒有開放任何寫入途徑
create table public.directors (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.attendance_records (
  -- 自助簽到時沿用用戶端的請求編號，網路中斷後重送即可辨認為同一次簽到
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.interns (id) on delete restrict,
  date date not null,
  check_in_at timestamptz,
  status public.attendance_status not null,
  source public.record_source not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (intern_id, date),
  check (source = 'manual' or check_in_at is not null)
);
create index attendance_records_date_idx on public.attendance_records (date);

-- 每日結案。該日出勤有變動時會刪除（稽核保留），須重新結案
create table public.day_closures (
  date date primary key,
  closed_at timestamptz not null default now(),
  closed_by uuid references auth.users (id) on delete set null,
  unresolved integer not null check (unresolved >= 0)
);

-- 簽到後的心情與打氣留言，皆可略過。心情只累計人數，留言不存作者，兩者都無法對應到個人。
-- 放在 private：主任也只能透過函式取得平均與留言，不能逐筆查詢
create table private.day_moods (
  date date not null,
  -- 5 很好、4 不錯、3 普通、2 有點累、1 不太好
  score integer not null check (score between 1 and 5),
  responses integer not null default 0,
  primary key (date, score)
);
-- 識別碼為隨機值且不記錄時間，避免與簽到順序對照出作者
create table private.day_messages (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  body text not null check (
    length(body) between 1 and 60 and body = trim(body) and body !~ '[[:cntrl:]]'
    and body !~* '@|https?:|www\.|line\s*id' and body !~ '([0-9０-９][-\s]?){6}')
);
create index day_messages_date_idx on private.day_messages (date);
-- 只記錄是否已回覆，避免重複；不記錄選了什麼或寫了什麼
create table private.day_participation (
  record_id uuid primary key references public.attendance_records (id) on delete cascade,
  mood boolean not null default false,
  message boolean not null default false
);

-- 頻率限制計數；key 由後端函式以來源位址加鹽雜湊後傳入，不保存原始 IP，逾一天即清除
create table private.rate_limits (
  key text not null,
  at timestamptz not null default clock_timestamp()
);
create index rate_limits_idx on private.rate_limits (key, at);
create index rate_limits_at_idx on private.rate_limits (at);

-- actor 為 null 代表自助簽到或後台操作。不設外鍵：帳號刪除後仍須保留是誰做的。
-- 不存姓名，只存內部識別碼；名冊刪除後即無法對應到個人。
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  table_name text not null,
  intern_id uuid,
  date date,
  -- { 欄位: [原值, 新值] }；姓名只記錄有變更，不記錄內容
  changes jsonb not null,
  reason text
);
create index audit_log_at_idx on public.audit_log (at desc);
