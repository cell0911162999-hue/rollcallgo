-- 我們的實習花園。選填的紀念功能，預設關閉；與簽到分開呼叫、分開交易，花園故障不影響出勤。
-- 不修改任何既有資料表的內容，只在 settings 新增一個開關。

-- 主任可讀，異動由既有的稽核觸發程序記錄
alter table public.settings add column garden_enabled boolean not null default false;

create table private.garden_plants (
  intern_id uuid primary key references public.interns (id) on delete cascade,
  -- 須與前端 FLOWERS 一致
  flower text not null check (flower in
    ('sunflower', 'tulip', 'daisy', 'lavender', 'cosmos', 'hydrangea', 'forget_me_not', 'poppy')),
  first_planted_date date not null,
  -- 到過的最高澆水次數。主任更正出勤後，已長成的樣子不會倒退；不另存每次澆水的日期
  waters integer not null default 0 check (waters >= 0),
  -- 花種是否已出現在共同花園。累積 3 人以上才一起公開，看不出是誰、何時種的
  published boolean not null default false
);
-- 共同里程碑，達成後不會消失
create table private.garden_milestones (id text primary key check (id = 'watered'));
-- 只能看共同花園的憑證。只存雜湊，不記錄屬於誰、何時發出；刪除資料列即可撤銷
create table private.garden_tokens (token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'));

alter table private.garden_plants enable row level security;
alter table private.garden_milestones enable row level security;
alter table private.garden_tokens enable row level security;
revoke all on private.garden_plants, private.garden_milestones, private.garden_tokens
  from public, anon, authenticated, service_role;

-- 標準 15 天的門檻依實習日數換算，須與前端 stageFor 一致
create function private.garden_stage(p_count integer, p_total integer) returns text
language sql immutable set search_path = '' as $$
  select id from (values ('seed', 1), ('sprout', 2), ('seedling', 4), ('growing', 6), ('bud', 9), ('opening', 12), ('bloom', 15)) s (id, start)
  where p_count > 0 and p_total > 0 and (start = 1 or p_count >= ceil(p_total * start / 15.0))
  order by start desc limit 1
$$;

create function private.require_garden() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select garden_enabled from public.settings) then raise exception '花園目前沒有開放'; end if;
end $$;

-- 以今天簽到的請求編號找出是哪一位。不看出勤狀態：主任更正後不能從花園察覺
create function private.garden_person(p_request_id uuid, p_today date) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_writable();
  select intern_id into v_id from public.attendance_records
  where id = p_request_id and check_in_at is not null and date = p_today and private.is_internship_day(date);
  if v_id is null then raise exception '請先完成今日簽到'; end if;
  return v_id;
end $$;

-- 澆水次數由簽到紀錄推導，重送或多支手機都不會多算。watered 只在次數真的增加時為 true
create function private.garden_own(p_intern_id uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p private.garden_plants;
  v_days date[] := private.internship_days();
  v_count integer;
  v_watered boolean;
begin
  select * into p from private.garden_plants where intern_id = p_intern_id;
  if not found then return '{"flower": null, "stage": null, "watered": false}'; end if;
  select count(*) into v_count from public.attendance_records
  where intern_id = p_intern_id and check_in_at is not null
    and date between p.first_planted_date and p_today and date = any (v_days);
  update private.garden_plants set waters = v_count where intern_id = p_intern_id and waters < v_count;
  v_watered := found;
  return jsonb_build_object('flower', p.flower, 'watered', v_watered, 'stage',
    case when p_today >= v_days[cardinality(v_days)] then 'bloom'
    else private.garden_stage(greatest(p.waters, v_count), cardinality(v_days)) end);
end $$;

-- 共同花園的公開範圍：花種種類與一個里程碑。不含人數、時間、個人進度；景觀由前端依行事曆決定
create function private.garden_shared(p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_days date[] := private.internship_days();
  v_last boolean := coalesce(p_today >= v_days[cardinality(v_days)], false);
  v_species jsonb;
begin
  -- 只計算到前一天，今天有誰簽到不會讓畫面改變
  if (select archived_at is null from public.settings)
    and not exists (select 1 from private.garden_milestones)
    and (select count(*) >= 2 * cardinality(v_days) and count(distinct g.intern_id) >= 3
         from private.garden_plants g join public.attendance_records r on r.intern_id = g.intern_id
         where r.check_in_at is not null and r.date >= g.first_planted_date and r.date < p_today and r.date = any (v_days))
  then insert into private.garden_milestones values ('watered') on conflict do nothing; end if;

  -- 最後一個實習日起，納入先前種下但還沒湊滿 3 人的花種；當天才種的隔天納入。未滿 3 人時一律不提供
  select case when count(*) >= 3 then jsonb_agg(distinct flower order by flower) else '[]' end into v_species
  from private.garden_plants where published or (v_last and first_planted_date < p_today);
  return jsonb_build_object(
    'species', v_species,
    'watered', exists (select 1 from private.garden_milestones),
    'exportable', v_last,
    'final', private.has_ended(p_today)
  );
end $$;

-- p_today 只供內部與測試指定；對外的 public_garden_* 固定使用伺服器當日
create function private.garden_today_on(p_request_id uuid, p_token_hash text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not (select garden_enabled from public.settings) then return '{"enabled": false}'; end if;
  v_id := private.garden_person(p_request_id, p_today);
  insert into private.garden_tokens values (p_token_hash) on conflict do nothing;
  return jsonb_build_object('enabled', true) || private.garden_own(v_id, p_today)
    || jsonb_build_object('garden', private.garden_shared(p_today));
end $$;

create function private.garden_plant_on(p_request_id uuid, p_flower text, p_token_hash text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.require_garden();
  v_id := private.garden_person(p_request_id, p_today);
  -- 依序處理，兩支手機同時選種只有一種成立，公開的批次也不會算錯
  perform pg_advisory_xact_lock(hashtextextended('garden', 0));
  insert into private.garden_plants (intern_id, flower, first_planted_date) values (v_id, p_flower, p_today)
  on conflict do nothing;
  if (select flower from private.garden_plants where intern_id = v_id) <> p_flower then
    raise exception '你已經種下一朵花了，不能更換';
  end if;
  if (select count(*) from private.garden_plants where not published) >= 3 then
    update private.garden_plants set published = true where not published;
  end if;
  return private.garden_today_on(p_request_id, p_token_hash, p_today);
exception when check_violation or not_null_violation then
  raise exception '請選擇花種';
end $$;

create function private.garden_snapshot_on(p_request_id uuid, p_token_hash text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_garden();
  if p_request_id is not null then perform private.garden_person(p_request_id, p_today);
  elsif not exists (select 1 from private.garden_tokens where token_hash = p_token_hash) then
    raise exception '花園憑證已失效，請在下次簽到後重新開啟';
  end if;
  return private.garden_shared(p_today);
end $$;

create function private.garden_final_on(p_token_hash text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_garden jsonb := private.garden_snapshot_on(null, p_token_hash, p_today);
begin
  if not (v_garden ->> 'exportable')::boolean then raise exception '花園還沒盛開，最後一個實習日再來看看'; end if;
  return (select jsonb_build_object(
    'environment', (select name from public.app_environment), 'school_name', school_name,
    'days', private.internship_days(), 'garden', v_garden) from public.settings);
end $$;

-- 對外函式，只授權 service_role ------------------------------------------------

create function public.public_garden_today(p_request_id uuid, p_token_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.garden_today_on(p_request_id, p_token_hash, private.taipei_date(now()))
$$;
create function public.public_garden_plant(p_request_id uuid, p_flower text, p_token_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.garden_plant_on(p_request_id, p_flower, p_token_hash, private.taipei_date(now()))
$$;
create function public.public_garden_snapshot(p_request_id uuid, p_token_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.garden_snapshot_on(p_request_id, p_token_hash, private.taipei_date(now()))
$$;
create function public.public_garden_final(p_token_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  select private.garden_final_on(p_token_hash, private.taipei_date(now()))
$$;

-- 主任端 ---------------------------------------------------------------------

create function public.set_garden_enabled(p_value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_director();
  perform private.require_writable();
  perform set_config('app.reason', '', true);
  update public.settings set garden_enabled = p_value where singleton;
end $$;

-- 與原版相同的檢查、順序與稽核，另外清除花園並關閉開關
create or replace function public.delete_internship_data(p_backup_confirmed boolean, p_confirmation text) returns void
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
  delete from private.garden_tokens where true;
  delete from private.garden_milestones where true;
  delete from private.garden_plants where true;
  delete from public.attendance_records where true;
  get diagnostics v_records = row_count;
  delete from public.interns where true;
  get diagnostics v_interns = row_count;
  update public.settings set archived_at = null, garden_enabled = false where singleton;
  perform set_config('app.purge', '', true);
  insert into public.audit_log (actor, action, table_name, changes)
  values (auth.uid(), 'purge', 'interns', jsonb_build_object('interns', v_interns, 'records', v_records));
end $$;

-- 執行權限 -------------------------------------------------------------------

do $$
declare f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
    where pronamespace = 'private'::regnamespace and (proname like 'garden\_%' or proname = 'require_garden') loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['public.set_garden_enabled(boolean)', 'public.delete_internship_data(boolean,text)']::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.public_garden_today(uuid,text)', 'public.public_garden_plant(uuid,text,text)',
    'public.public_garden_snapshot(uuid,text)', 'public.public_garden_final(text)']::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
