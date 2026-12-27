-- 영아부: 관리자 화면에서 반 이름을 바꿀 수 있게 이름 칸을 더한다. 여러 번 실행해도 된다.
-- 기존 반·학생·출석 기록은 바뀌지 않는다. 이름을 바꾸지 않은 반은 전처럼 "26년생 1반"으로 보인다.
alter table infant.classes add column if not exists name text
  check (char_length(name) between 1 and 12);

notify pgrst, 'reload schema';

-- 확인: 반 목록이 나오고 name 칸이 비어 있으면 완료
select id, grade, no, name from infant.classes order by grade, no;
