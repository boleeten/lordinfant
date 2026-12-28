-- 영아부 캘린더 일정 표 추가 (2026-12-28). lordkinder 프로젝트 SQL Editor 에서 한 번 실행한다. 여러 번 실행해도 된다.
-- ⚠️ infant 스키마 전용. public(유아유치부)과 이미 있는 표·기록은 건드리지 않는다.
begin;

create table if not exists infant.calendar_events (
  id text primary key,
  title text not null check (char_length(title) between 1 and 40),
  category text not null default 'event' check (char_length(category) <= 20), -- 태그. 이름은 앱(src/lib/calendar.ts)에서 정한다
  place text check (place is null or char_length(place) <= 40),
  memo text check (memo is null or char_length(memo) <= 1000),
  start_date date not null,
  end_date date not null,
  start_time time, -- 비어 있으면 하루 종일
  end_time time,
  created_by uuid references infant.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (end_time is null or start_time is not null),
  check (start_date <> end_date or end_time is null or end_time > start_time)
);
alter table infant.calendar_events add column if not exists series_id text; -- 매주·매월 반복으로 함께 만든 일정끼리 같은 값
create index if not exists calendar_events_date_idx on infant.calendar_events (start_date, end_date);
alter table infant.calendar_events enable row level security;

-- 보기: 로그인한 모든 교사·관리자 / 등록·수정·삭제: 관리자(일반 '운영'·최고)만
drop policy if exists calendar_read on infant.calendar_events;
create policy calendar_read on infant.calendar_events for select to authenticated using (infant.is_member());
drop policy if exists calendar_write on infant.calendar_events;
create policy calendar_write on infant.calendar_events for all to authenticated using (infant.is_admin()) with check (infant.is_admin());

grant select, insert, update, delete on infant.calendar_events to authenticated;
grant all on infant.calendar_events to service_role;
revoke all on infant.calendar_events from anon;

commit;

notify pgrst, 'reload schema';

-- 확인용: 0 이 나오면 완료 (아직 등록한 일정이 없다는 뜻)
select count(*) as "등록된 일정" from infant.calendar_events;
