-- 영아부(infant) 달란트 2027년 규칙: 암송 2점(한 달 1번), 축복기도문은 주마다 횟수(0~7)를 적고 한 달 합계로 점수 계산
-- lordkinder 프로젝트 SQL Editor 에서 한 번 실행. 다시 실행해도 괜찮다. 2026년까지의 기록·규칙과 public 스키마는 그대로 둔다.
begin;

alter table infant.talents add column if not exists times int check (times between 1 and 7);
alter table infant.talents drop constraint if exists talents_amount_check;
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'infant.talents'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%amount%'
  loop
    execute format('alter table infant.talents drop constraint %I', c);
  end loop;
end $$;
alter table infant.talents add constraint talents_amount_check
  check ((kind = 'family' and amount = 1) or (kind = 'verse' and amount in (1, 2)) or (kind = 'prayer' and ((amount = 1 and times is null) or (amount = 0 and times is not null))) or (kind = 'spend' and amount < 0) or (kind = 'bonus' and amount > 0));

create or replace function infant.guard_talent() returns trigger
language plpgsql security definer set search_path = infant as $$
declare n int; earned int; spent int; y int := extract(year from new.date);
begin
  perform pg_advisory_xact_lock(hashtext('talent:' || new.student_id));
  if y >= 2027 and ((new.kind = 'prayer' and new.times is null) or (new.kind = 'verse' and new.amount <> 2)) then
    raise exception '달란트 규칙이 바뀌었습니다. 앱을 완전히 닫았다가 다시 열어 주세요.';
  elsif y < 2027 and (new.times is not null or (new.kind = 'verse' and new.amount <> 1)) then
    raise exception '새 달란트 규칙은 2027년부터 쓸 수 있습니다.';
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
    if n >= (case when new.kind = 'prayer' then 3 when y >= 2027 then 1 else 2 end) then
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

-- 축복기도문 횟수만 고칠 수 있다
drop policy if exists talents_update on infant.talents;
create policy talents_update on infant.talents for update to authenticated
  using (kind = 'prayer' and times is not null and (infant.is_admin() or infant.is_staff() or infant.teaches_student(student_id)))
  with check (kind = 'prayer' and times is not null and author_id = auth.uid() and (infant.is_admin() or infant.is_staff() or infant.teaches_student(student_id)));
grant update on infant.talents to authenticated;

commit;

notify pgrst, 'reload schema';

-- 확인용: times 한 줄이 나오면 완료
select column_name from information_schema.columns
where table_schema = 'infant' and table_name = 'talents' and column_name = 'times';
