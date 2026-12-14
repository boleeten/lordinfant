-- 영아부 달란트 기능 추가 (2026-12-14). lordkinder 프로젝트 SQL Editor 에서 한 번 실행한다. 여러 번 실행해도 된다.
-- ⚠️ infant 스키마 전용. public(유아유치부)은 건드리지 않는다.
begin;
set local search_path = infant, extensions;

-- ───────── 달란트 (영아부 전용, 2026-12-14) ─────────
-- 출석 1코인은 student_marks 로 계산하고 저장하지 않는다. 여기에는 암송(+2)·기도문(+3)·사용(음수)만 한 줄씩 넣는다.
-- 나중에 자유 코인을 쓰면 kind 'bonus' 를 쓴다.
create table if not exists infant.talents (
  id text primary key,
  student_id text not null references infant.students (id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('verse', 'prayer', 'spend', 'bonus')),
  amount int not null,
  memo text check (memo is null or char_length(memo) <= 40),
  author_id uuid not null references infant.profiles (id),
  created_at timestamptz not null default now(),
  check ((kind = 'verse' and amount = 2) or (kind = 'prayer' and amount = 3) or (kind = 'spend' and amount < 0) or (kind = 'bonus' and amount > 0))
);
create index if not exists talents_student_idx on infant.talents (student_id, date);
alter table infant.talents enable row level security;

-- 한 달 한도(암송 2번, 기도문 3번)와 남은 코인보다 많이 쓰기를 DB에서도 막는다
create or replace function infant.guard_talent() returns trigger
language plpgsql security definer set search_path = infant as $$
declare n int; earned int; spent int; y int := extract(year from new.date);
begin
  perform pg_advisory_xact_lock(hashtext('talent:' || new.student_id));
  if new.kind in ('verse', 'prayer') then
    select count(*) into n from talents
      where student_id = new.student_id and kind = new.kind and date_trunc('month', date) = date_trunc('month', new.date);
    if n >= (case new.kind when 'verse' then 2 else 3 end) then
      raise exception '이번 달 % 한도를 넘었습니다.', case new.kind when 'verse' then '말씀 암송' else '축복기도문' end;
    end if;
  elsif new.kind = 'spend' then
    select coalesce(sum(amount) filter (where amount > 0), 0), coalesce(-sum(amount) filter (where amount < 0), 0) into earned, spent
      from talents where student_id = new.student_id and extract(year from date) = y;
    earned := earned + (select count(*) from student_marks where student_id = new.student_id and mark = 'P' and extract(year from date) = y);
    if spent - new.amount > earned then
      raise exception '남은 코인(%)보다 많이 쓸 수 없습니다.', earned - spent;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_talent on infant.talents;
create trigger guard_talent before insert on infant.talents for each row execute function infant.guard_talent();

-- 보기·체크·사용·취소: 관리자 또는 그 학생 반을 맡은 교사. 고치기(update)는 없다 (지우고 다시 넣는다)
drop policy if exists talents_read on infant.talents;
create policy talents_read on infant.talents for select to authenticated using (is_admin() or is_staff() or teaches_student(student_id));
drop policy if exists talents_insert on infant.talents;
create policy talents_insert on infant.talents for insert to authenticated with check (author_id = auth.uid() and (is_admin() or is_staff() or teaches_student(student_id)));
drop policy if exists talents_delete on infant.talents;
create policy talents_delete on infant.talents for delete to authenticated using (is_admin() or is_staff() or teaches_student(student_id));

grant select, insert, delete on infant.talents to authenticated;
grant all on infant.talents to service_role;
revoke all on infant.talents from anon;
commit;

-- 확인용: '달란트 표' 가 1 이면 완료
select count(*) as "달란트 표" from pg_tables where schemaname = 'infant' and tablename = 'talents';
