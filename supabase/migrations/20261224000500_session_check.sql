-- 除了是主任，登入狀態也必須仍然存在。更改共用密碼時會登出其他裝置，已開啟的畫面立即失效，
-- 不必等到權杖過期
create or replace function private.is_director() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.directors where user_id = (select auth.uid()))
    and exists (select 1 from auth.sessions
      where id = ((select auth.jwt()) ->> 'session_id')::uuid and user_id = (select auth.uid()))
$$;
