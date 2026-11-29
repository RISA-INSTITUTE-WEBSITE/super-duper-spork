-- Disposable CI database: minimal contract of the inspected Supabase schema.
-- Never run this fixture against a hosted project.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users values ('30000000-0000-4000-8000-000000000001'), ('30000000-0000-4000-8000-000000000002');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.risa_user_roles (
  user_id uuid primary key, role text not null check (role = 'admin')
);
alter table public.risa_user_roles enable row level security;
grant select on public.risa_user_roles to authenticated;
create policy own_role on public.risa_user_roles for select to authenticated
using (user_id = auth.uid());

create table public.risa_courses (id uuid primary key, is_published boolean not null);
create table public.risa_enrollments (
  student_id uuid not null, course_id uuid not null references public.risa_courses(id),
  status text not null check (status in ('active', 'completed', 'withdrawn')),
  primary key (student_id, course_id)
);
create table public.risa_enrolment_requests (
  course_id uuid not null references public.risa_courses(id), student_id uuid not null,
  email text not null, status text not null check (status in ('pending', 'approved', 'declined')),
  reviewed_at timestamptz, primary key (course_id, student_id)
);
create table public.risa_programmes (id uuid primary key);
create table public.risa_policies (id uuid primary key);
create table public.risa_lecturer_assignments (lecturer_id uuid not null, course_id uuid not null references public.risa_courses(id), primary key (lecturer_id,course_id));
alter table public.risa_lecturer_assignments enable row level security;
grant select on public.risa_lecturer_assignments to authenticated;
create policy own_assignment on public.risa_lecturer_assignments for select to authenticated using (lecturer_id=auth.uid());
grant select on public.risa_courses to authenticated;
create table public.risa_course_materials (id uuid primary key);
create table public.risa_course_topics (id uuid primary key);
create table public.risa_study_notes (id uuid primary key);
create table public.risa_module_sections (id uuid primary key);
create table public.risa_topic_videos (id uuid primary key);
create table public.risa_topic_quizzes (id uuid primary key);
create table public.risa_quiz_questions (id uuid primary key);
create table public.risa_quiz_answer_keys (id uuid primary key);
create table public.risa_study_note_images (id uuid primary key);
alter table public.risa_enrollments enable row level security;
alter table public.risa_enrolment_requests enable row level security;
grant select, insert, update, delete on public.risa_enrollments to authenticated;
grant select, insert, update on public.risa_enrolment_requests to authenticated;
create policy admin_enrolments on public.risa_enrollments for all to authenticated
using (exists (select 1 from public.risa_user_roles where user_id = auth.uid() and role = 'admin'))
with check (exists (select 1 from public.risa_user_roles where user_id = auth.uid() and role = 'admin'));
create policy own_enrolments on public.risa_enrollments for select to authenticated
using (student_id = auth.uid());
create policy admin_requests on public.risa_enrolment_requests for all to authenticated
using (exists (select 1 from public.risa_user_roles where user_id = auth.uid() and role = 'admin'))
with check (exists (select 1 from public.risa_user_roles where user_id = auth.uid() and role = 'admin'));
create policy own_requests on public.risa_enrolment_requests for select to authenticated
using (student_id = auth.uid());
insert into public.risa_user_roles values ('10000000-0000-4000-8000-000000000001', 'admin');
insert into public.risa_courses
select ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, true
from generate_series(1, 5) n;
insert into public.risa_enrolment_requests (course_id, student_id, email, status)
select id, '30000000-0000-4000-8000-000000000001', 'fixture@example.invalid', 'pending'
from public.risa_courses;
insert into public.risa_enrollments values
('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'completed'),
('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', 'withdrawn');
