-- 영아부(infant) 달란트: 패밀리타임 1코인 추가 (일주일에 1번까지)
-- Supabase(lordkinder) SQL Editor에서 한 번 실행. 다시 실행해도 괜찮다. 기존 기록과 public 스키마는 건드리지 않는다.
begin;

-- 1) 달란트 종류에 family 를 더한다 (종류·코인 값 check 제약을 찾아 지우고 다시 만든다)
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'infant.talents'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%verse%'
  loop
    execute format('alter table infant.talents drop constraint %I', c);
  end loop;
end $$;
alter table infant.talents add constraint talents_kind_check
  check (kind in ('verse', 'prayer', 'family', 'spend', 'bonus'));
alter table infant.talents add constraint talents_amount_check
  check ((kind in ('verse', 'prayer', 'family') and amount = 1) or (kind = 'spend' and amount < 0) or (kind = 'bonus' and amount > 0));

-- 2) 일주일(일요일~토요일) 1번 한도를 DB에서도 막는다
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
  elsif new.kind = 'family' then
    if exists (select 1 from talents where student_id = new.student_id and kind = 'family'
        and date - extract(dow from date)::int = new.date - extract(dow from new.date)::int) then
      raise exception '패밀리타임은 일주일에 1번까지입니다.';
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

commit;
