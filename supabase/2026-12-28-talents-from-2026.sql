-- 영아부(infant) 달란트: 새 규칙을 2026년 1월부터 적용 (2026-12-28-talents-2027.sql 을 먼저 실행한 뒤 실행)
-- 이미 체크한 2026년 기록을 새 방식으로 옮긴다. 원본은 infant.talents_backup_2026 에 남는다. 다시 실행해도 괜찮다.
--   축복기도문: 예전 체크 한 번 = 1회. 같은 주의 체크는 한 줄(times)로 합친다
--   말씀 암송: 한 달에 한 줄만 남기고 2점으로 바꾼다
begin;

create table if not exists infant.talents_backup_2026 as
  select * from infant.talents where date >= '2026-01-01' and date < '2027-01-01' and kind in ('verse', 'prayer');
alter table infant.talents_backup_2026 enable row level security;
revoke all on infant.talents_backup_2026 from anon, authenticated;

create or replace function infant.guard_talent() returns trigger
language plpgsql security definer set search_path = infant as $$
declare n int; earned int; spent int; y int := extract(year from new.date);
begin
  perform pg_advisory_xact_lock(hashtext('talent:' || new.student_id));
  if y >= 2026 and ((new.kind = 'prayer' and new.times is null) or (new.kind = 'verse' and new.amount <> 2)) then
    raise exception '달란트 규칙이 바뀌었습니다. 앱을 완전히 닫았다가 다시 열어 주세요.';
  elsif y < 2026 and (new.times is not null or (new.kind = 'verse' and new.amount <> 1)) then
    raise exception '새 달란트 규칙은 2026년부터 쓸 수 있습니다.';
  end if;
  if new.kind = 'prayer' and new.times is not null then
    -- 학생·주일마다 한 줄
    if exists (select 1 from talents where student_id = new.student_id and kind = 'prayer' and id <> new.id
        and date - extract(dow from date)::int = new.date - extract(dow from new.date)::int) then
      raise exception '이 주의 축복기도문 횟수가 이미 있습니다.';
    end if;
  elsif new.kind in ('verse', 'prayer') then
    select count(*) into n from talents
      where student_id = new.student_id and kind = new.kind and id <> new.id and date_trunc('month', date) = date_trunc('month', new.date);
    if n >= (case when new.kind = 'prayer' then 3 when y >= 2026 then 1 else 2 end) then
      raise exception '이번 달 % 한도를 넘었습니다.', case new.kind when 'verse' then '말씀 암송' else '축복기도문' end;
    end if;
  elsif new.kind = 'family' then
    if exists (select 1 from talents where student_id = new.student_id and kind = 'family' and id <> new.id
        and date - extract(dow from date)::int = new.date - extract(dow from new.date)::int) then
      raise exception '패밀리타임은 일주일에 1번까지입니다.';
    end if;
  elsif new.kind = 'spend' then
    select coalesce(sum(amount) filter (where amount > 0), 0), coalesce(-sum(amount) filter (where amount < 0), 0) into earned, spent
      from talents where student_id = new.student_id and extract(year from date) = y;
    earned := earned + (select count(*) from student_marks where student_id = new.student_id and mark = 'P' and extract(year from date) = y);
    -- 축복기도문: 한 달 합계 1~10회 1점, 11~20회 2점, 21회 이상 3점
    earned := earned + (select coalesce(sum(least(3, ceil(m.total / 10.0))), 0) from (
      select sum(times) as total from talents where student_id = new.student_id and kind = 'prayer' and times is not null and extract(year from date) = y
      group by date_trunc('month', date)) m);
    if spent - new.amount > earned then
      raise exception '남은 코인(%)보다 많이 쓸 수 없습니다.', earned - spent;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_talent on infant.talents;
create trigger guard_talent before insert or update on infant.talents for each row execute function infant.guard_talent();

create temp table old_prayer on commit drop as
  select student_id, date - extract(dow from date)::int as sunday, least(7, count(*))::int as times,
         (array_agg(author_id order by created_at))[1] as author_id, min(created_at) as created_at
  from infant.talents where kind = 'prayer' and times is null and date >= '2026-01-01'
  group by 1, 2;
delete from infant.talents where kind = 'prayer' and times is null and date >= '2026-01-01';
insert into infant.talents (id, student_id, date, kind, amount, times, author_id, created_at)
  select 'prayer-' || student_id || '-' || sunday, student_id, sunday, 'prayer', 0, times, author_id, created_at from old_prayer
  on conflict (id) do nothing;

delete from infant.talents t using infant.talents k
  where t.kind = 'verse' and k.kind = 'verse' and t.student_id = k.student_id and t.date >= '2026-01-01'
    and date_trunc('month', t.date) = date_trunc('month', k.date)
    and (k.date, k.created_at, k.id) < (t.date, t.created_at, t.id);
update infant.talents set amount = 2 where kind = 'verse' and amount = 1 and date >= '2026-01-01';

commit;

-- 확인용: 옮기기 전 기록 수, 남은 예전 방식 기록 수(0이어야 완료), 이미 리셋한 기록 수
select (select count(*) from infant.talents_backup_2026) as "보관한 원본",
       (select count(*) from infant.talents where date >= '2026-01-01' and ((kind = 'prayer' and times is null) or (kind = 'verse' and amount = 1))) as "남은 예전 기록",
       (select count(*) from infant.talents where date >= '2026-01-01' and kind = 'spend') as "리셋 기록";
