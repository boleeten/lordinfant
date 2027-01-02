-- Supabase lordkinder 프로젝트, infant 스키마(영아부)만 바꾼다. 여러 번 실행해도 된다.
begin;

-- 부장교사 홈의 '이번 달 생일': 부장은 학생 정보를 볼 권한이 없어, 자기 부 학생의 이름·반·생일 날짜만 이 함수로 준다.
-- 태어난 해·연락처·알레르기·사진은 주지 않는다.
create or replace function infant.head_birthdays(m int)
returns table (id text, name text, class_id text, day int)
language sql stable security definer set search_path = infant as $$
  select s.id, s.name, s.class_id, extract(day from s.birth_date)::int
  from students s
  join classes c on c.id = s.class_id
  join profiles p on p.id = auth.uid() and p.active and 'head' = any (p.roles) and coalesce(p."group", 1) = c."group"
  where extract(month from s.birth_date) = m and s.status not in ('졸업', '교회이동')
  order by 4, 2;
$$;
revoke all on function infant.head_birthdays(int) from public, anon;
grant execute on function infant.head_birthdays(int) to authenticated;

commit;

notify pgrst, 'reload schema';

select count(*) as "생일 함수 (1이면 정상)" from pg_proc where oid = to_regprocedure('infant.head_birthdays(int)');
