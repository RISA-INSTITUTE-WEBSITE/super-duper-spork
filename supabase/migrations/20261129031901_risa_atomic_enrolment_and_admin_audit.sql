-- RISA-006 and RISA-010. Apply before deploying the RPC-based application.
-- Invoker permissions and existing RLS remain effective during review.
create or replace function public.risa_review_enrolment(
  p_course_id uuid, p_student_id uuid, p_decision text
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  current_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.risa_user_roles
    where user_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved', 'declined')
     or p_course_id is null or p_student_id is null then
    return false;
  end if;

  -- Serialize decisions for the same request; a second reviewer sees the final state.
  perform 1 from public.risa_enrolment_requests
    where course_id = p_course_id and student_id = p_student_id
      and status = 'pending'
    for update;
  if not found then return false; end if;

  if p_decision = 'approved' then
    insert into public.risa_enrollments (course_id, student_id, status)
    values (p_course_id, p_student_id, 'active')
    on conflict (student_id, course_id) do nothing;
    select status into current_status from public.risa_enrollments
      where course_id = p_course_id and student_id = p_student_id
      for update;
    if current_status is null or current_status not in ('active', 'completed') then
      return false;
    end if;
  end if;

  update public.risa_enrolment_requests
    set status = p_decision, reviewed_at = now()
    where course_id = p_course_id and student_id = p_student_id
      and status = 'pending';
  if not found then
    raise exception 'Enrolment request changed during review';
  end if;
  return true;
end;
$$;
revoke all on function public.risa_review_enrolment(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function public.risa_review_enrolment(uuid, uuid, text)
to authenticated;

-- Append-only to application roles; never store full rows, emails, tokens or content.
create schema if not exists risa_internal;
revoke all on schema risa_internal from public, anon, authenticated;

create table public.risa_admin_audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid not null,
  resource text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  resource_keys jsonb not null
);
alter table public.risa_admin_audit_events enable row level security;
revoke all on public.risa_admin_audit_events from public, anon, authenticated;
grant select on public.risa_admin_audit_events to authenticated;
create policy "Administrators read administrative audit events"
on public.risa_admin_audit_events for select to authenticated
using (exists (
  select 1 from public.risa_user_roles
  where user_id = (select auth.uid()) and role = 'admin'
));
create index risa_admin_audit_events_time_idx
on public.risa_admin_audit_events (occurred_at desc, id desc);

-- A private trigger needs definer permissions solely to append to the protected log.
-- Explicit schema names, empty search path, no user-supplied SQL or callable public RPC.
create function risa_internal.record_admin_mutation()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  row_data jsonb;
begin
  if actor is null or not exists (
    select 1 from public.risa_user_roles
    where user_id = actor and role = 'admin'
  ) then
    return null;
  end if;
  if TG_OP = 'DELETE' then
    row_data := to_jsonb(OLD);
  else
    row_data := to_jsonb(NEW);
  end if;
  insert into public.risa_admin_audit_events
    (actor_id, resource, operation, resource_keys)
  values (actor, TG_TABLE_NAME, TG_OP, jsonb_strip_nulls(jsonb_build_object(
    'id', row_data->'id', 'slug', row_data->'slug',
    'course_id', row_data->'course_id', 'student_id', row_data->'student_id',
    'topic_id', row_data->'topic_id', 'lecturer_id', row_data->'lecturer_id',
    'status', row_data->'status'
  )));
  return null;
end;
$$;
revoke all on function risa_internal.record_admin_mutation()
from public, anon, authenticated;

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_courses
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_enrollments
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_enrolment_requests
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_programmes
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_policies
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_lecturer_assignments
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_course_materials
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_course_topics
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_study_notes
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_module_sections
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_topic_videos
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_topic_quizzes
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_quiz_questions
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_quiz_answer_keys
for each row execute function risa_internal.record_admin_mutation();

create trigger risa_record_admin_mutation
after insert or update or delete on public.risa_study_note_images
for each row execute function risa_internal.record_admin_mutation();
notify pgrst, 'reload schema';
