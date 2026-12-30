-- 교사 얼굴 사진 (본인 등록). Supabase lordkinder 프로젝트, infant 스키마만 바꾼다. 여러 번 실행해도 된다.
begin;

alter table infant.profiles add column if not exists photo text;
alter table infant.profiles drop constraint if exists profiles_photo_size;
alter table infant.profiles add constraint profiles_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 24000));

-- 얼굴 사진은 본인만 바꿀 수 있다. 다른 사람이 바꾸려 하면 원래 사진을 그대로 둔다
create or replace function infant.guard_profile_photo() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is not null and auth.uid() <> old.id then new.photo := old.photo; end if;
  return new;
end $$;
drop trigger if exists guard_profile_photo on infant.profiles;
create trigger guard_profile_photo before update on infant.profiles for each row execute function infant.guard_profile_photo();

commit;

notify pgrst, 'reload schema';

select count(*) as "사진 칸 (1이면 정상)" from information_schema.columns
where table_schema = 'infant' and table_name = 'profiles' and column_name = 'photo';
