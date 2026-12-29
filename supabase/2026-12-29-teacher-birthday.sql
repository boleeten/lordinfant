-- 교사 생년월일(양력/음력). Supabase lordkinder 프로젝트, infant 스키마만 바꾼다. 여러 번 실행해도 된다.
begin;

-- 음력에는 2월 30일도 있어서 date 대신 'YYYY-MM-DD' 글자로 저장한다
alter table infant.profiles add column if not exists birth_date text;
alter table infant.profiles add column if not exists birth_lunar boolean not null default false;
alter table infant.profiles drop constraint if exists profiles_birth_date_check;
alter table infant.profiles add constraint profiles_birth_date_check check (birth_date is null or birth_date ~ '^\d{4}-\d{2}-\d{2}$');

-- 관리자가 아닌 교사는 생년월일을 바꿀 수 없다 (나머지 규칙은 그대로)
create or replace function infant.guard_profile() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is null then return new; end if;            -- 서비스 키(서버)는 통과
  if 'owner' = any (old.roles) and auth.uid() <> old.id then
    raise exception '목사님 계정은 변경할 수 없습니다.';
  end if;
  if 'super' = any (old.roles) and auth.uid() <> old.id and not has_role('owner') then
    raise exception '최고 관리자 계정은 목사님만 변경할 수 있습니다.';
  end if;
  if new.roles is distinct from old.roles and (new.roles && array['super', 'owner'] or old.roles && array['super', 'owner']) and not has_role('owner') then
    raise exception '최고 관리자 권한은 목사님만 부여하거나 해제할 수 있습니다.';
  end if;
  if not is_admin() or (new.roles is distinct from old.roles and not has_role('super')) then
    new.roles := old.roles;
  end if;
  if not is_admin() then
    new.login_id := old.login_id; new.name := old.name; new."group" := old."group";
    new.title := old.title; new.active := old.active; new.admin_scope := old.admin_scope;
    new.birth_date := old.birth_date; new.birth_lunar := old.birth_lunar;
  end if;
  return new;
end $$;

commit;

notify pgrst, 'reload schema';

select count(*) as "생년월일 칸 (2면 정상)" from information_schema.columns
where table_schema = 'infant' and table_name = 'profiles' and column_name in ('birth_date', 'birth_lunar');
