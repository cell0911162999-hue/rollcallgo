-- 虛構測試資料，只能用於測試專案。所有人名皆為虛構。
do $$
declare
  v_today date := (now() at time zone 'Asia/Taipei')::date;
begin
  if (select name from public.app_environment) <> 'test' then raise exception '這不是測試環境，不可匯入虛構資料'; end if;
  if exists (select 1 from public.interns) then raise exception '名冊已有資料，不重複匯入'; end if;

  -- 實習期間設為涵蓋今天，隨時都能測試；今天是週末時視為補課日
  update public.settings set
    start_date = v_today - 7, end_date = v_today + 13, roster_public = true,
    makeup_days = case when extract(isodow from v_today) > 5 then array[v_today] else '{}' end;

  insert into public.interns (class_name, name, active_from) values
    ('101', '林予安', v_today - 7), ('101', '陳柏睿', v_today - 7),
    ('102', '黃子晴', v_today - 7), ('102', '吳承翰', v_today - 7),
    ('201', '張語彤', v_today - 7), ('201', '李宥廷', v_today - 7),
    ('202', '王思妤', v_today - 7), ('202', '周冠宇', v_today - 7);
end $$;
