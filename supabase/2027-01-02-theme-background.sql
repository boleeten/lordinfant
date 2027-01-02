-- 화면 선택 배경이미지 (한 장만 저장). Supabase lordkinder 프로젝트, infant 스키마만 바꾼다. 여러 번 실행해도 된다.
--  * 보기: 로그인한 교사·관리자
--  * 올리기·바꾸기·삭제: 계정 총괄(owner)만
begin;

create table if not exists infant.theme_background (
  id int primary key default 1 check (id = 1),
  image text not null check (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) <= 720000),
  width int not null check (width > 0),
  height int not null check (height > 0),
  bytes int not null check (bytes > 0),
  updated_at timestamptz not null default now()
);
alter table infant.theme_background enable row level security;
revoke all on infant.theme_background from public, anon, authenticated;
grant select, insert, update, delete on infant.theme_background to authenticated;

drop policy if exists theme_bg_read on infant.theme_background;
create policy theme_bg_read on infant.theme_background for select to authenticated using (infant.is_member());
drop policy if exists theme_bg_insert on infant.theme_background;
create policy theme_bg_insert on infant.theme_background for insert to authenticated with check (infant.is_member() and infant.has_role('owner'));
drop policy if exists theme_bg_update on infant.theme_background;
create policy theme_bg_update on infant.theme_background for update to authenticated
  using (infant.is_member() and infant.has_role('owner')) with check (infant.is_member() and infant.has_role('owner'));
drop policy if exists theme_bg_delete on infant.theme_background;
create policy theme_bg_delete on infant.theme_background for delete to authenticated using (infant.is_member() and infant.has_role('owner'));

commit;

notify pgrst, 'reload schema';

select count(*) as "배경이미지 권한 (4면 정상)" from pg_policies where schemaname = 'infant' and tablename = 'theme_background';
