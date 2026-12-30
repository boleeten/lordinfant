-- 교사 팀 배정 (행정팀·기획팀 등). Supabase lordkinder 프로젝트, infant 스키마만 바꾼다. 여러 번 실행해도 된다.
begin;

alter table infant.profiles add column if not exists teams text[] not null default '{}';

-- 팀은 관리자만 바꿀 수 있다
create or replace function infant.guard_profile_teams() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is not null and not is_admin() then new.teams := old.teams; end if;
  return new;
end $$;
drop trigger if exists guard_profile_teams on infant.profiles;
create trigger guard_profile_teams before update on infant.profiles for each row execute function infant.guard_profile_teams();

commit;

notify pgrst, 'reload schema';
