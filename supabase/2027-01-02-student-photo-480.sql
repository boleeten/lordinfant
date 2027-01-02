-- 학생 사진 해상도 480×480: 한 장 크기 제한을 약 70KB로 늘린다. Supabase lordkinder 프로젝트, infant 스키마만 바꾼다. 여러 번 실행해도 된다.
begin;

alter table infant.students drop constraint if exists students_photo_size;
alter table infant.students add constraint students_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 100000));

commit;

select count(*) as "크기 제한 (1이면 정상)" from pg_constraint
where conrelid = 'infant.students'::regclass and conname = 'students_photo_size' and pg_get_constraintdef(oid) like '%100000%';
