-- 영아부(infant) 달란트: 축복기도문 3코인 → 1코인, 말씀 암송 2코인 → 1코인 (한 달 3번 / 2번 한도는 그대로)
-- Supabase SQL Editor에서 한 번 실행. public 스키마는 건드리지 않는다.
begin;
set local search_path = infant, extensions;

-- 1) 코인 값 규칙 바꾸기 (이름 없이 만든 check 제약을 찾아 지운다)
do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'infant.talents'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%verse%amount%'
  loop
    execute format('alter table infant.talents drop constraint %I', c);
  end loop;
end $$;

-- 2) 이미 저장된 체크를 1코인으로
update infant.talents set amount = 1 where kind in ('verse', 'prayer') and amount <> 1;

alter table infant.talents add constraint talents_amount_check
  check ((kind in ('verse', 'prayer') and amount = 1) or (kind = 'spend' and amount < 0) or (kind = 'bonus' and amount > 0));

-- 3) 이미 한 반기 리셋(6/30, 12/31)이 있으면 바뀐 코인에 맞게 다시 계산 (지금 달란트가 0이 되게)
--    같은 반기에 리셋이 여러 줄이면 하나만 남긴다
delete from infant.talents t using infant.talents u
  where t.kind = 'spend' and u.kind = 'spend' and t.student_id = u.student_id and t.date = u.date
    and to_char(t.date, 'MM-DD') in ('06-30', '12-31') and (t.created_at, t.id) < (u.created_at, u.id);

create temp table reset_fix on commit drop as
select t.id,
  (select coalesce(sum(x.amount), 0) from infant.talents x
     where x.student_id = t.student_id and x.amount > 0 and x.date between h.s and t.date)
  + (select count(*) from infant.student_marks m
     where m.student_id = t.student_id and m.mark = 'P' and m.date between h.s and t.date) as earned
from infant.talents t
cross join lateral (select (case when extract(month from t.date) = 6 then date_trunc('year', t.date) else date_trunc('year', t.date) + interval '6 months' end)::date as s) h
where t.kind = 'spend' and to_char(t.date, 'MM-DD') in ('06-30', '12-31');

update infant.talents t set amount = -f.earned from reset_fix f where t.id = f.id and f.earned > 0;
delete from infant.talents t using reset_fix f where t.id = f.id and f.earned = 0;

commit;
