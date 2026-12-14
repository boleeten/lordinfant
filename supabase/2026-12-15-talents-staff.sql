-- 영아부(infant) 달란트: 행정팀원(staff)도 달란트를 보고 체크·수정할 수 있게
-- Supabase SQL Editor에서 한 번 실행. public 스키마는 건드리지 않는다.
-- (리셋은 화면에서 관리자만 보이지만, 리셋 기록도 talents 행이라 DB에서는 같은 권한을 쓴다)
begin;
set local search_path = infant, extensions;

drop policy if exists talents_read on infant.talents;
create policy talents_read on infant.talents for select to authenticated
  using (is_admin() or is_staff() or teaches_student(student_id));

drop policy if exists talents_insert on infant.talents;
create policy talents_insert on infant.talents for insert to authenticated
  with check (author_id = auth.uid() and (is_admin() or is_staff() or teaches_student(student_id)));

drop policy if exists talents_delete on infant.talents;
create policy talents_delete on infant.talents for delete to authenticated
  using (is_admin() or is_staff() or teaches_student(student_id));

commit;
