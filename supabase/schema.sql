-- 주님의교회 영아부 출석관리 — 전체 설정 (이 파일 하나만 실행)
-- ⚠️⚠️ 이 파일은 lordkinder Supabase 프로젝트의 `infant` 스키마 전용이다.
--     같은 프로젝트의 `public` 스키마는 유아유치부가 쓰고 있다. 이 파일은 public 을 전혀 건드리지 않는다.
--     다른 스키마용으로 고쳐 쓰거나, 아래 'set local search_path' 줄을 지우고 실행하지 말 것.
-- 사용법: Supabase 대시보드 → SQL Editor 에 전체를 붙여넣고 Run. 여러 번 실행해도 된다.
-- 실행 뒤 Settings → Data API → Exposed schemas 에 infant 를 더해야 앱이 표를 읽을 수 있다.
-- 맨 아래에서 처음 쓸 반(26년생 2개 반, 25년생 4개 반, 새친구반)도 함께 만든다.

begin;
create schema if not exists infant;
-- 이 실행 안에서 이름 앞에 스키마가 없는 표·함수는 모두 infant 의 것으로 찾는다
-- (특히 권한 정책 안의 is_admin() 등이 유아유치부의 public 함수를 가리키지 않게 한다)
set local search_path = infant, extensions;

-- ───────── 테이블 ─────────
create table if not exists infant.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null unique,            -- 로그인 아이디. Auth 이메일은 `${login_id}@infant.attendance.local`
  name text not null,
  roles text[] not null default '{teacher}', -- teacher | head | staff(행정팀원) | admin | super | owner
  "group" int check ("group" in (1, 2)),
  title text,
  active boolean not null default true,
  must_change_password boolean not null default true,
  push_allowed boolean not null default false,
  admin_scope text,
  birth_date text check (birth_date is null or birth_date ~ '^\d{4}-\d{2}-\d{2}$'), -- 교사 생년월일. 음력 2월 30일도 있어 글자로 저장
  birth_lunar boolean not null default false, -- true면 음력
  teams text[] not null default '{}', -- 배정된 팀 (행정팀·기획팀 등, 여러 개 가능)
  photo text -- 본인이 등록한 얼굴 사진. 480×480으로 줄인 이미지(data URL)
);
alter table infant.profiles drop constraint if exists profiles_photo_size;
alter table infant.profiles add constraint profiles_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 100000));

create table if not exists infant.classes (
  id text primary key,                       -- 예: g1-4-1, 새친구반은 g1-new
  "group" int not null check ("group" in (1, 2)),
  grade int not null check (grade = 0 or grade between 1 and 2), -- 1 = 26년생, 2 = 25년생, 0 = 새친구반
  no int not null,
  capacity int not null default 10,
  name text check (char_length(name) between 1 and 12), -- 관리자가 바꾼 반 이름. 없으면 "26년생 1반"처럼 나이·번호로 표시
  unique ("group", grade, no)
);

create table if not exists infant.teacher_assignments (
  user_id uuid not null references infant.profiles (id) on delete cascade,
  class_id text not null references infant.classes (id) on delete cascade,
  kind text not null check (kind in ('담임', '보조')),
  primary key (user_id, class_id, kind)
);

create table if not exists infant.students (
  id text primary key,
  name text not null,
  gender text check (gender in ('남', '여')),
  birth_date date, -- 생년월일. 관리자와 그 반 교사가 입력·수정
  class_id text references infant.classes (id), -- 비어 있으면 반 미배정
  status text not null default '등록' check (status in ('등록', '새친구', '장결자', '교회이동', '졸업')),
  mother_phone text not null default '', -- 엄마·아빠 중 하나는 앱에서 필수로 받는다
  father_phone text not null default '',
  allergy text not null default '' check (char_length(allergy) <= 200),
  visitor boolean not null default false, -- 새친구반의 단순 방문: 3주 연속 출석해도 반 배정 대상이 아님
  photo text  -- 잘라서 줄인 480×480 이미지(data URL). 원본은 저장하지 않는다
);
-- 사진 용량 제한(약 18KB 이하): 무료 한도(DB 500MB) 안에서 관리하기 위한 장치
alter table infant.students drop constraint if exists students_photo_size;
alter table infant.students add constraint students_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 100000));

-- 같은 주일·같은 학생의 출석은 한 줄만 존재한다(중복 방지). 줄이 없으면 미확인.
create table if not exists infant.student_marks (
  date date not null,
  student_id text not null references infant.students (id) on delete cascade,
  mark text not null check (mark in ('P', 'A')),
  primary key (date, student_id)
);

create table if not exists infant.teacher_marks (
  date date not null,
  teacher_id uuid not null references infant.profiles (id) on delete cascade,
  mark text not null check (mark in ('P', 'A')),
  primary key (date, teacher_id)
);

-- 출석부 완료 상태. target 은 `class:<반 id>` 또는 `group:<1|2>`
create table if not exists infant.sessions (
  date date not null,
  target text not null,
  completed boolean not null default false,
  saved_at timestamptz not null default now(),
  saved_by uuid references infant.profiles (id),
  primary key (date, target)
);

create table if not exists infant.visit_notes (
  id text primary key,
  student_id text not null references infant.students (id) on delete cascade,
  date date not null,
  reason text,
  content text not null default '',
  author_id uuid not null references infant.profiles (id),
  created_at timestamptz not null default now()
);
-- 최고 관리자의 심방 답변 (이미 만든 DB에도 다시 실행하면 열이 추가된다)
alter table infant.visit_notes add column if not exists reply text;
alter table infant.visit_notes add column if not exists reply_by uuid references infant.profiles (id);
alter table infant.visit_notes add column if not exists reply_at timestamptz;

create table if not exists infant.notifications (
  id text primary key,
  user_id uuid not null references infant.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  date date not null,
  created_at timestamptz not null default now(),
  read boolean not null default false
);
alter table infant.notifications add column if not exists link text;

create table if not exists infant.notification_logs (
  id text primary key,
  at timestamptz not null default now(),
  mode text not null,
  user_id uuid references infant.profiles (id) on delete set null,
  target text not null,
  result text not null
);

create table if not exists infant.audit_logs (
  id text primary key,
  at timestamptz not null default now(),
  actor_id text not null,
  type text not null,
  target text not null,
  before text not null default '',
  after text not null default ''
);

create table if not exists infant.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'
);
insert into infant.settings (id) values (1) on conflict do nothing;

create table if not exists infant.push_subscriptions (
  user_id uuid not null references infant.profiles (id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  primary key (user_id, endpoint)
);

-- ───────── 권한 확인 함수 ─────────
create or replace function infant.has_role(r text) returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from profiles where id = auth.uid() and active and r = any (roles));
$$;

create or replace function infant.is_admin() returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from profiles where id = auth.uid() and active and roles && array['admin', 'super']);
$$;

-- 행정팀원: 모든 반의 학생 정보를 보고 학생 출석체크만 한다. 학생·교사 정보 수정과 심방노트는 안 된다.
create or replace function infant.is_staff() returns boolean
language sql stable security definer set search_path = infant as $$
  select has_role('staff');
$$;

-- 관리자가 발급한 활성 계정(프로필이 있는 교사)인지. 스스로 가입한 계정은 프로필이 없으므로 false
create or replace function infant.is_member() returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from profiles where id = auth.uid() and active);
$$;

create or replace function infant.my_group() returns int
language sql stable security definer set search_path = infant as $$
  select "group" from profiles where id = auth.uid();
$$;

create or replace function infant.teaches(cid text) returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from teacher_assignments a join profiles p on p.id = a.user_id where a.user_id = auth.uid() and p.active and a.class_id = cid);
$$;

create or replace function infant.teaches_student(sid text) returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from students s join teacher_assignments a on a.class_id = s.class_id join profiles p on p.id = a.user_id where s.id = sid and a.user_id = auth.uid() and p.active);
$$;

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

-- ───────── 계정 보호 트리거 ─────────
-- 본인은 알림 허용·비밀번호 변경 플래그만 바꿀 수 있고, 최고 관리자 계정은 목사님(owner)만 바꿀 수 있다.
create or replace function infant.guard_profile() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is null then return new; end if;            -- 서비스 키(서버)는 통과
  if 'owner' = any (old.roles) and auth.uid() <> old.id then
    raise exception '목사님 계정은 변경할 수 없습니다.';
  end if;
  if 'super' = any (old.roles) and auth.uid() <> old.id and not has_role('owner') then
    raise exception '최고 관리자 계정은 목사님만 변경할 수 있습니다.';
  end if;
  if new.roles is distinct from old.roles and (new.roles && array['super', 'owner'] or old.roles && array['super', 'owner']) and not has_role('owner') then
    raise exception '최고 관리자 권한은 목사님만 부여하거나 해제할 수 있습니다.';
  end if;
  if not is_admin() or (new.roles is distinct from old.roles and not has_role('super')) then
    new.roles := old.roles;
  end if;
  if not is_admin() then
    new.login_id := old.login_id; new.name := old.name; new."group" := old."group";
    new.title := old.title; new.active := old.active; new.admin_scope := old.admin_scope;
    new.birth_date := old.birth_date; new.birth_lunar := old.birth_lunar;
  end if;
  return new;
end $$;

drop trigger if exists guard_profile on infant.profiles;
create trigger guard_profile before update on infant.profiles for each row execute function infant.guard_profile();

-- 얼굴 사진은 본인만 바꿀 수 있다. 다른 사람이 바꾸려 하면 원래 사진을 그대로 둔다
create or replace function infant.guard_profile_photo() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is not null and auth.uid() <> old.id then new.photo := old.photo; end if;
  return new;
end $$;
drop trigger if exists guard_profile_photo on infant.profiles;
create trigger guard_profile_photo before update on infant.profiles for each row execute function infant.guard_profile_photo();

-- 팀은 관리자만 바꿀 수 있다
create or replace function infant.guard_profile_teams() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is not null and not is_admin() then new.teams := old.teams; end if;
  return new;
end $$;
drop trigger if exists guard_profile_teams on infant.profiles;
create trigger guard_profile_teams before update on infant.profiles for each row execute function infant.guard_profile_teams();

-- 담당 교사는 학생의 사진·생년월일·성별·연락처·알레르기·단순 방문 표시를 바꿀 수 있다. 이름·반·상태는 관리자만.
create or replace function infant.guard_student() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  new.name := old.name; new.class_id := old.class_id; new.status := old.status;
  return new;
end $$;

drop trigger if exists guard_student on infant.students;
create trigger guard_student before update on infant.students for each row execute function infant.guard_student();

-- 심방 답변은 최고 관리자만 쓰고 고친다. 노트 본문·사유는 작성자(또는 관리자)만 바꾼다.
create or replace function infant.guard_note() returns trigger
language plpgsql security definer set search_path = infant as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not has_role('super') then new.reply := null; new.reply_by := null; new.reply_at := null; end if;
    return new;
  end if;
  if not has_role('super') then
    new.reply := old.reply; new.reply_by := old.reply_by; new.reply_at := old.reply_at;
  elsif new.reply is distinct from old.reply then
    new.reply_by := case when new.reply is null then null else auth.uid() end;
    new.reply_at := case when new.reply is null then null else now() end;
  end if;
  if old.author_id <> auth.uid() and not is_admin() then
    new.content := old.content; new.reason := old.reason;
  end if;
  new.author_id := old.author_id; new.student_id := old.student_id;
  return new;
end $$;

drop trigger if exists guard_note on infant.visit_notes;
create trigger guard_note before insert or update on infant.visit_notes for each row execute function infant.guard_note();

-- ───────── RLS ─────────
alter table infant.profiles enable row level security;
alter table infant.classes enable row level security;
alter table infant.teacher_assignments enable row level security;
alter table infant.students enable row level security;
alter table infant.student_marks enable row level security;
alter table infant.teacher_marks enable row level security;
alter table infant.sessions enable row level security;
alter table infant.visit_notes enable row level security;
alter table infant.notifications enable row level security;
alter table infant.notification_logs enable row level security;
alter table infant.audit_logs enable row level security;
alter table infant.settings enable row level security;
alter table infant.push_subscriptions enable row level security;

-- 이름·담당 표시를 위해 등록된 교사는 프로필·반·배정을 읽을 수 있다. (본인 프로필은 비활성이어도 읽어서 '사용 중지' 안내를 띄운다)
drop policy if exists profiles_read on infant.profiles;
create policy profiles_read on infant.profiles for select to authenticated using (id = auth.uid() or is_member());
drop policy if exists profiles_update on infant.profiles;
create policy profiles_update on infant.profiles for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

drop policy if exists classes_read on infant.classes;
create policy classes_read on infant.classes for select to authenticated using (is_member());
drop policy if exists classes_write on infant.classes;
create policy classes_write on infant.classes for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists assign_read on infant.teacher_assignments;
create policy assign_read on infant.teacher_assignments for select to authenticated using (is_member());
drop policy if exists assign_write on infant.teacher_assignments;
create policy assign_write on infant.teacher_assignments for all to authenticated using (is_admin()) with check (is_admin());

-- 일반 교사는 담당 반 학생만 볼 수 있다.
drop policy if exists students_read on infant.students;
create policy students_read on infant.students for select to authenticated using (is_admin() or is_staff() or teaches(class_id));
drop policy if exists students_insert on infant.students;
create policy students_insert on infant.students for insert to authenticated with check (is_admin());
drop policy if exists students_update on infant.students;
create policy students_update on infant.students for update to authenticated using (is_admin() or teaches(class_id)) with check (is_admin() or teaches(class_id));
drop policy if exists students_delete on infant.students;
create policy students_delete on infant.students for delete to authenticated using (is_admin());

drop policy if exists smarks_all on infant.student_marks;
create policy smarks_all on infant.student_marks for all to authenticated
  using (is_admin() or is_staff() or teaches_student(student_id)) with check (is_admin() or is_staff() or teaches_student(student_id));

-- 부장교사는 자기 부서 교사(본인 포함)만, 교사는 본인 기록만 읽는다.
drop policy if exists tmarks_read on infant.teacher_marks;
create policy tmarks_read on infant.teacher_marks for select to authenticated
  using (is_admin() or is_staff() or teacher_id = auth.uid() or (has_role('head') and (select "group" from infant.profiles p where p.id = teacher_id) = my_group()));
drop policy if exists tmarks_write on infant.teacher_marks;
create policy tmarks_write on infant.teacher_marks for all to authenticated
  using (is_admin() or (has_role('head') and (select "group" from infant.profiles p where p.id = teacher_id) = my_group()))
  with check (is_admin() or (has_role('head') and (select "group" from infant.profiles p where p.id = teacher_id) = my_group()));

drop policy if exists sessions_read on infant.sessions;
create policy sessions_read on infant.sessions for select to authenticated using (is_member());
drop policy if exists sessions_write on infant.sessions;
create policy sessions_write on infant.sessions for all to authenticated
  using (is_admin() or (target like 'class:%' and (is_staff() or teaches(substr(target, 7)))) or (has_role('head') and target = 'group:' || my_group()))
  with check (is_admin() or (target like 'class:%' and (is_staff() or teaches(substr(target, 7)))) or (has_role('head') and target = 'group:' || my_group()));

drop policy if exists notes_read on infant.visit_notes;
create policy notes_read on infant.visit_notes for select to authenticated using (has_role('super') or teaches_student(student_id));
drop policy if exists notes_insert on infant.visit_notes;
create policy notes_insert on infant.visit_notes for insert to authenticated with check (author_id = auth.uid() and (is_admin() or is_staff() or teaches_student(student_id)));
drop policy if exists notes_update on infant.visit_notes;
create policy notes_update on infant.visit_notes for update to authenticated using (author_id = auth.uid() or is_admin()) with check (author_id = auth.uid() or is_admin());

drop policy if exists notif_read on infant.notifications;
create policy notif_read on infant.notifications for select to authenticated using (user_id = auth.uid() or is_admin());
drop policy if exists notif_update on infant.notifications;
create policy notif_update on infant.notifications for update to authenticated using (user_id = auth.uid() or is_admin()) with check (user_id = auth.uid() or is_admin());
drop policy if exists notif_insert on infant.notifications;
create policy notif_insert on infant.notifications for insert to authenticated with check (is_admin());

drop policy if exists nlogs_all on infant.notification_logs;
create policy nlogs_all on infant.notification_logs for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists audit_read on infant.audit_logs;
create policy audit_read on infant.audit_logs for select to authenticated using (has_role('super') or (is_admin() and type not like '심방%')); -- 일반 관리자에게는 심방 관련 이력을 숨긴다
drop policy if exists audit_insert on infant.audit_logs;
create policy audit_insert on infant.audit_logs for insert to authenticated with check (actor_id = auth.uid()::text and is_member());
drop policy if exists audit_update on infant.audit_logs;
create policy audit_update on infant.audit_logs for update to authenticated using (false);

drop policy if exists settings_read on infant.settings;
create policy settings_read on infant.settings for select to authenticated using (is_member());
drop policy if exists settings_write on infant.settings;
create policy settings_write on infant.settings for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists push_own on infant.push_subscriptions;
create policy push_own on infant.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────── 교사별 메세지 전달 (2026-11-18) ─────────
-- 1) 메세지 본문 (여러 명에게 보내도 1건)
create table if not exists infant.teacher_messages (
  id text primary key,
  title text not null check (char_length(title) between 1 and 50),
  body text not null default '' check (char_length(body) <= 5000),
  images text[] not null default '{}',          -- 저장소 경로: {메세지id}/{번호}.jpg
  links jsonb not null default '[]',            -- [{ "url": "https://…", "label": "…" }]
  sender_id uuid references infant.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2) 받는 사람과 읽음 기록 (교사마다 1줄)
create table if not exists infant.teacher_message_recipients (
  message_id text not null references infant.teacher_messages (id) on delete cascade,
  user_id uuid not null references infant.profiles (id) on delete cascade,
  read_at timestamptz,
  primary key (message_id, user_id)
);
create index if not exists tmr_user_idx on infant.teacher_message_recipients (user_id);

alter table infant.teacher_messages enable row level security;
alter table infant.teacher_message_recipients enable row level security;

-- 받는 사람인지 확인 (정책 안에서 서로 참조하며 무한 반복되지 않도록 함수로 분리)
create or replace function infant.receives_message(mid text) returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from teacher_message_recipients r join profiles p on p.id = r.user_id where r.message_id = mid and r.user_id = auth.uid() and p.active);
$$;

-- 메세지: 관리자는 전부, 교사는 자기에게 온 것만 읽는다. 보내기·삭제는 관리자만.
drop policy if exists tmsg_read on infant.teacher_messages;
create policy tmsg_read on infant.teacher_messages for select to authenticated using (is_admin() or receives_message(id));
drop policy if exists tmsg_insert on infant.teacher_messages;
create policy tmsg_insert on infant.teacher_messages for insert to authenticated with check (is_admin());
drop policy if exists tmsg_delete on infant.teacher_messages;
create policy tmsg_delete on infant.teacher_messages for delete to authenticated using (is_admin());

-- 받는 사람: 관리자는 전부, 교사는 본인 줄만 읽는다. 교사는 본인 줄의 '읽은 시각'만 바꿀 수 있다.
drop policy if exists tmr_read on infant.teacher_message_recipients;
create policy tmr_read on infant.teacher_message_recipients for select to authenticated using (is_admin() or (user_id = auth.uid() and is_member()));
drop policy if exists tmr_insert on infant.teacher_message_recipients;
create policy tmr_insert on infant.teacher_message_recipients for insert to authenticated with check (is_admin());
drop policy if exists tmr_delete on infant.teacher_message_recipients;
create policy tmr_delete on infant.teacher_message_recipients for delete to authenticated using (is_admin());
drop policy if exists tmr_update on infant.teacher_message_recipients;
create policy tmr_update on infant.teacher_message_recipients for update to authenticated
  using (user_id = auth.uid() and is_member()) with check (user_id = auth.uid() and is_member());
revoke update on infant.teacher_message_recipients from authenticated;
grant update (read_at) on infant.teacher_message_recipients to authenticated;

-- 3) 사진 저장소: 비공개, 장당 500KB, 사진 형식만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('infant-message-images', 'infant-message-images', false, 512000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 512000, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists infant_msgimg_read on storage.objects;
create policy infant_msgimg_read on storage.objects for select to authenticated
  using (bucket_id = 'infant-message-images' and (infant.is_admin() or infant.receives_message((storage.foldername(name))[1])));
drop policy if exists infant_msgimg_insert on storage.objects;
create policy infant_msgimg_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'infant-message-images' and infant.is_admin());
drop policy if exists infant_msgimg_delete on storage.objects;
create policy infant_msgimg_delete on storage.objects for delete to authenticated
  using (bucket_id = 'infant-message-images' and infant.is_admin());

-- 2026-11-18 메세지 내용 5,000자로 늘림 (이미 만든 표용)
alter table infant.teacher_messages drop constraint if exists teacher_messages_body_check;
alter table infant.teacher_messages add constraint teacher_messages_body_check check (char_length(body) <= 5000);

-- ───────── 메세지 회수 / 삭제 분리 (2026-11-18) ─────────
alter table infant.teacher_messages add column if not exists hidden_at timestamptz;
alter table infant.teacher_message_recipients add column if not exists deleted_at timestamptz;

-- 관리자는 메세지를 숨김 처리(수정)할 수 있다
drop policy if exists tmsg_update on infant.teacher_messages;
create policy tmsg_update on infant.teacher_messages for update to authenticated using (is_admin()) with check (is_admin());

-- 교사는 본인 줄의 '읽은 시각'과 '지운 시각'만 바꿀 수 있다
revoke update on infant.teacher_message_recipients from authenticated;
grant update (read_at, deleted_at) on infant.teacher_message_recipients to authenticated;

-- 교사가 지운 메세지는 본문·사진도 더 이상 열 수 없게 한다
create or replace function infant.receives_message(mid text) returns boolean
language sql stable security definer set search_path = infant as $$
  select exists (select 1 from teacher_message_recipients r join profiles p on p.id = r.user_id where r.message_id = mid and r.user_id = auth.uid() and r.deleted_at is null and p.active);
$$;

-- ───────── 심방노트 대화 (2026-11-23) ─────────

create table if not exists infant.note_comments (
  id text primary key,
  note_id text not null references infant.visit_notes (id) on delete cascade,
  author_id uuid not null references infant.profiles (id),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists note_comments_note_idx on infant.note_comments (note_id, created_at);
alter table infant.note_comments enable row level security;

-- 그 심방노트를 볼 수 있는 사람인지 (최고 관리자 또는 그 학생 반 교사. 일반 관리자는 볼 수 없다)
create or replace function infant.sees_note(nid text) returns boolean
language sql stable security definer set search_path = infant as $$
  select has_role('super') or exists (select 1 from visit_notes n where n.id = nid and teaches_student(n.student_id));
$$;

drop policy if exists ncom_read on infant.note_comments;
create policy ncom_read on infant.note_comments for select to authenticated using (sees_note(note_id));
drop policy if exists ncom_insert on infant.note_comments;
create policy ncom_insert on infant.note_comments for insert to authenticated
  with check (author_id = auth.uid() and is_member() and (has_role('super') or exists (select 1 from visit_notes n where n.id = note_id and teaches_student(n.student_id))));
drop policy if exists ncom_update on infant.note_comments;
create policy ncom_update on infant.note_comments for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists ncom_delete on infant.note_comments;
create policy ncom_delete on infant.note_comments for delete to authenticated using (author_id = auth.uid());

-- ───────── 달란트 (영아부 전용, 2026-12-14) ─────────
-- 출석 1코인은 student_marks 로 계산하고 저장하지 않는다. 여기에는 암송·기도문·패밀리타임(모두 +1)·사용(음수)만 한 줄씩 넣는다.
-- 나중에 자유 코인을 쓰면 kind 'bonus' 를 쓴다.
create table if not exists infant.talents (
  id text primary key,
  student_id text not null references infant.students (id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('verse', 'prayer', 'family', 'spend', 'bonus')),
  amount int not null,
  times int check (times between 1 and 7), -- 2026년부터 축복기도문: 그 주에 한 횟수
  memo text check (memo is null or char_length(memo) <= 40),
  author_id uuid not null references infant.profiles (id),
  created_at timestamptz not null default now(),
  constraint talents_amount_check check ((kind = 'family' and amount = 1) or (kind = 'verse' and amount in (1, 2)) or (kind = 'prayer' and ((amount = 1 and times is null) or (amount = 0 and times is not null))) or (kind = 'spend' and amount < 0) or (kind = 'bonus' and amount > 0))
);
create index if not exists talents_student_idx on infant.talents (student_id, date);
alter table infant.talents enable row level security;

-- 한 달 한도(암송 2번, 기도문 3번), 일주일 한도(패밀리타임 1번, 일요일~토요일)와 남은 코인보다 많이 쓰기를 DB에서도 막는다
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

-- 보기·체크·사용·취소: 관리자 또는 그 학생 반을 맡은 교사. 고치기(update)는 축복기도문 횟수만
drop policy if exists talents_read on infant.talents;
create policy talents_read on infant.talents for select to authenticated using (is_admin() or is_staff() or teaches_student(student_id));
drop policy if exists talents_insert on infant.talents;
create policy talents_insert on infant.talents for insert to authenticated with check (author_id = auth.uid() and (is_admin() or is_staff() or teaches_student(student_id)));
drop policy if exists talents_delete on infant.talents;
create policy talents_delete on infant.talents for delete to authenticated using (is_admin() or is_staff() or teaches_student(student_id));

drop policy if exists talents_update on infant.talents;
create policy talents_update on infant.talents for update to authenticated
  using (kind = 'prayer' and times is not null and (infant.is_admin() or infant.is_staff() or infant.teaches_student(student_id)))
  with check (kind = 'prayer' and times is not null and author_id = auth.uid() and (infant.is_admin() or infant.is_staff() or infant.teaches_student(student_id)));
grant update on infant.talents to authenticated;

-- ───────── 캘린더 (영아부 전용, 2026-12-28) ─────────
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

-- ───────── 화면 선택 배경이미지 (한 장만 저장) ─────────
-- 보기는 로그인한 교사·관리자, 올리기·바꾸기·삭제는 계정 총괄(owner)만
create table if not exists infant.theme_background (
  id int primary key default 1 check (id = 1),
  image text not null check (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) <= 720000),
  width int not null check (width > 0),
  height int not null check (height > 0),
  bytes int not null check (bytes > 0),
  updated_at timestamptz not null default now()
);
alter table infant.theme_background enable row level security;

drop policy if exists theme_bg_read on infant.theme_background;
create policy theme_bg_read on infant.theme_background for select to authenticated using (infant.is_member());
drop policy if exists theme_bg_insert on infant.theme_background;
create policy theme_bg_insert on infant.theme_background for insert to authenticated with check (infant.is_member() and infant.has_role('owner'));
drop policy if exists theme_bg_update on infant.theme_background;
create policy theme_bg_update on infant.theme_background for update to authenticated
  using (infant.is_member() and infant.has_role('owner')) with check (infant.is_member() and infant.has_role('owner'));
drop policy if exists theme_bg_delete on infant.theme_background;
create policy theme_bg_delete on infant.theme_background for delete to authenticated using (infant.is_member() and infant.has_role('owner'));

-- ───────── 표 접근 권한 ─────────
-- 새 Supabase 프로젝트는 표 권한을 자동으로 주지 않을 수 있어 직접 준다. 실제로 보이는 줄은 위의 RLS 정책이 정한다.
-- 로그인하지 않은 사용자(anon)에게는 아무 권한도 주지 않는다.
-- anon 은 스키마를 볼 수만 있고(Data API 노출에 필요) 표 권한은 없다
grant usage on schema infant to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema infant to authenticated;
grant all on all tables in schema infant to service_role;
revoke all on all tables in schema infant from anon;
grant execute on all functions in schema infant to authenticated, service_role;
grant all on all sequences in schema infant to authenticated, service_role;
-- 교사는 메세지 수신 줄의 '읽은 시각'과 '지운 시각'만 바꿀 수 있다 (위의 전체 권한보다 뒤에 와야 한다)
revoke update on infant.teacher_message_recipients from authenticated;
grant update (read_at, deleted_at) on infant.teacher_message_recipients to authenticated;

-- ───────── 출석 실시간 반영 ─────────
do $$
declare t text;
begin
  foreach t in array array['student_marks', 'teacher_marks', 'sessions'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'infant' and tablename = t) then
      execute format('alter publication supabase_realtime add table infant.%I', t);
    end if;
  end loop;
end $$;

-- ───────── 반 편성 ─────────
-- 한 부(1부)만 운영: 26년생 1·2반, 25년생 1·2·3·4반, 새친구반 1개 (모두 7개).
-- 반이 하나도 없을 때만 넣는다. 다시 실행해도 관리자가 지운 반이 되살아나지 않는다.
-- 반을 더할 때는 관리자 화면 '그룹·반 관리 → 반 추가'를 쓴다.
insert into infant.classes (id, "group", grade, no)
select v.* from (
  select format('g1-1-%s', n), 1, 1, n from generate_series(1, 2) n
  union all
  select format('g1-2-%s', n), 1, 2, n from generate_series(1, 4) n
  union all
  select 'g1-new', 1, 0, 1
) v
where not exists (select 1 from infant.classes);

commit;

-- 확인용: 처음 실행했을 때 표 19개, 반 7개(일반 6 + 새친구 1)가 나오면 완료
select count(*) as "만들어진 표", (select count(*) from infant.classes) as "반" from pg_tables where schemaname = 'infant';
