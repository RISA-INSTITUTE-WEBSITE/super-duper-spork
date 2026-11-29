-- RAAMS-01–05: module-scoped plans, immutable publication and submissions.
-- Writes are restricted to explicitly authorized RPCs; direct application DML is denied.
create table public.risa_assessment_plans (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  period text not null check (char_length(btrim(period)) between 1 and 80),
  status text not null default 'draft' check (status in ('draft','published')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  published_by uuid,
  published_at timestamptz,
  unique (course_id, period),
  unique (id, course_id),
  check ((status='draft' and published_at is null and published_by is null)
    or (status='published' and published_at is not null and published_by is not null))
);

create table public.risa_assessments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null,
  plan_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  kind text not null check (kind in ('test','assignment','quiz','exam','practical','project','presentation')),
  weight integer not null check (weight between 1 and 100),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (plan_id,course_id) references public.risa_assessment_plans(id,course_id) on delete cascade,
  unique (id,course_id),
  check (closes_at > opens_at)
);

create table public.risa_question_bank (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  difficulty text not null check (difficulty in ('introductory','intermediate','advanced')),
  learning_outcome text not null default '' check (char_length(learning_outcome) <= 500),
  kind text not null check (kind in ('short','numeric','derivation','essay','code')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 6000),
  marking_guidance text not null default '' check (char_length(marking_guidance) <= 6000),
  points integer not null check (points between 1 and 100),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (id,course_id)
);

-- Student-readable snapshots never contain marking guidance.
create table public.risa_assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  course_id uuid not null,
  bank_id uuid not null,
  position integer not null check (position between 1 and 50),
  kind text not null check (kind in ('short','numeric','derivation','essay','code')),
  prompt text not null check (char_length(prompt) between 1 and 6000),
  points integer not null check (points between 1 and 100),
  foreign key (assessment_id,course_id) references public.risa_assessments(id,course_id) on delete cascade,
  foreign key (bank_id,course_id) references public.risa_question_bank(id,course_id) on delete restrict,
  unique (assessment_id,position),
  unique (assessment_id,bank_id)
);

create table public.risa_assessment_submissions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  course_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  answers jsonb not null check (jsonb_typeof(answers)='object' and octet_length(answers::text)<=131072),
  submitted_at timestamptz not null default now(),
  foreign key (assessment_id,course_id) references public.risa_assessments(id,course_id) on delete restrict,
  unique (assessment_id,student_id)
);

create index risa_assessment_plan_course_idx on public.risa_assessment_plans(course_id,created_at desc);
create index risa_assessment_plan_idx on public.risa_assessments(plan_id);
create index risa_assessment_course_idx on public.risa_assessments(course_id,opens_at);
create index risa_question_bank_course_idx on public.risa_question_bank(course_id,topic);
create index risa_assessment_question_course_idx on public.risa_assessment_questions(course_id);
create index risa_assessment_submission_student_idx on public.risa_assessment_submissions(student_id,submitted_at desc);
create index risa_assessment_submission_course_idx on public.risa_assessment_submissions(course_id,submitted_at desc);

create function risa_internal.raams_staff(p_course uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.risa_user_roles where user_id=auth.uid() and role='admin')
    or exists (select 1 from public.risa_lecturer_assignments
      where lecturer_id=auth.uid() and course_id=p_course)
  )
$$;
create function risa_internal.raams_learner(p_course uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.risa_enrollments e join public.risa_courses c on c.id=e.course_id
    where e.student_id=auth.uid() and e.course_id=p_course and e.status='active' and c.is_published
  )
$$;
revoke all on function risa_internal.raams_staff(uuid),risa_internal.raams_learner(uuid)
from public,anon,authenticated;
grant execute on function risa_internal.raams_staff(uuid),risa_internal.raams_learner(uuid) to authenticated;

alter table public.risa_assessment_plans enable row level security;
revoke all on public.risa_assessment_plans from public,anon,authenticated;
grant select on public.risa_assessment_plans to authenticated;
alter table public.risa_assessments enable row level security;
revoke all on public.risa_assessments from public,anon,authenticated;
grant select on public.risa_assessments to authenticated;
alter table public.risa_question_bank enable row level security;
revoke all on public.risa_question_bank from public,anon,authenticated;
grant select on public.risa_question_bank to authenticated;
alter table public.risa_assessment_questions enable row level security;
revoke all on public.risa_assessment_questions from public,anon,authenticated;
grant select on public.risa_assessment_questions to authenticated;
alter table public.risa_assessment_submissions enable row level security;
revoke all on public.risa_assessment_submissions from public,anon,authenticated;
grant select on public.risa_assessment_submissions to authenticated;
create policy raams_staff_read on public.risa_assessment_plans for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_staff_read on public.risa_assessments for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_staff_read on public.risa_question_bank for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_staff_read on public.risa_assessment_questions for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_staff_read on public.risa_assessment_submissions for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_learner_read on public.risa_assessment_plans for select to authenticated
using (status='published' and risa_internal.raams_learner(course_id));
create policy raams_learner_read on public.risa_assessments for select to authenticated
using (risa_internal.raams_learner(course_id) and exists (
  select 1 from public.risa_assessment_plans p where p.id=plan_id and p.status='published'
));
create policy raams_learner_read on public.risa_assessment_questions for select to authenticated
using (risa_internal.raams_learner(course_id) and exists (
  select 1 from public.risa_assessments a
  join public.risa_assessment_plans p on p.id=a.plan_id
  where a.id=assessment_id and p.status='published' and a.opens_at<=now()
));
create policy raams_own_submissions on public.risa_assessment_submissions for select to authenticated
using (student_id=auth.uid());

-- Serialize authoring by module. The trusted function derives actor and copies snapshots.
-- Only draft plans can be modified. All identifiers are scoped to the assigned module.
create function risa_internal.raams_author(p_course uuid,p_action text,p_payload jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  actor uuid := auth.uid();
  result_id uuid;
  plan_row public.risa_assessment_plans%rowtype;
  assessment_row public.risa_assessments%rowtype;
  bank_row public.risa_question_bank%rowtype;
  next_position integer;
begin
  if actor is null or not risa_internal.raams_staff(p_course) then
    raise exception 'Module staff access required' using errcode='42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>65536 then
    raise exception 'Invalid assessment payload';
  end if;
  perform 1 from public.risa_courses where id=p_course for update;
  if not found then raise exception 'Module unavailable'; end if;

  if p_action='create_plan' then
    insert into public.risa_assessment_plans(course_id,title,period,created_by)
    values(p_course,btrim(p_payload->>'title'),btrim(p_payload->>'period'),actor)
    returning id into result_id;
    return result_id;
  elsif p_action='create_question' then
    insert into public.risa_question_bank(course_id,topic,difficulty,learning_outcome,kind,prompt,marking_guidance,points,created_by)
    values(p_course,btrim(p_payload->>'topic'),p_payload->>'difficulty',
      coalesce(p_payload->>'learning_outcome',''),p_payload->>'kind',btrim(p_payload->>'prompt'),
      coalesce(p_payload->>'marking_guidance',''),(p_payload->>'points')::integer,actor)
    returning id into result_id;
    return result_id;
  end if;

  select * into plan_row from public.risa_assessment_plans
  where id=(p_payload->>'plan_id')::uuid and course_id=p_course for update;
  if not found or plan_row.status<>'draft' then raise exception 'Draft plan required'; end if;

  if p_action='create_assessment' then
    if (select count(*) from public.risa_assessments where plan_id=plan_row.id)>=40 then
      raise exception 'Assessment limit reached';
    end if;
    insert into public.risa_assessments(course_id,plan_id,title,kind,weight,instructions,opens_at,closes_at)
    values(p_course,plan_row.id,btrim(p_payload->>'title'),p_payload->>'kind',
      (p_payload->>'weight')::integer,coalesce(p_payload->>'instructions',''),
      (p_payload->>'opens_at')::timestamp at time zone 'Africa/Johannesburg',
      (p_payload->>'closes_at')::timestamp at time zone 'Africa/Johannesburg')
    returning id into result_id;
    return result_id;
  elsif p_action='publish_plan' then
    if (select coalesce(sum(weight),0) from public.risa_assessments where plan_id=plan_row.id)<>100
       or exists (select 1 from public.risa_assessments a where a.plan_id=plan_row.id
         and (a.closes_at<=now() or not exists (
           select 1 from public.risa_assessment_questions q where q.assessment_id=a.id
         ))) then
      raise exception 'Publication requires 100 percent total weight, questions and future deadlines';
    end if;
    update public.risa_assessment_plans set status='published',published_by=actor,published_at=now()
    where id=plan_row.id;
    return plan_row.id;
  elsif p_action='remove_plan' then
    delete from public.risa_assessment_plans where id=plan_row.id;
    return plan_row.id;
  end if;

  select * into assessment_row from public.risa_assessments
  where id=(p_payload->>'assessment_id')::uuid and plan_id=plan_row.id and course_id=p_course;
  if not found then raise exception 'Assessment unavailable'; end if;

  if p_action='attach_question' then
    select * into bank_row from public.risa_question_bank
    where id=(p_payload->>'bank_id')::uuid and course_id=p_course;
    if not found then raise exception 'Question unavailable'; end if;
    select candidate into next_position from generate_series(1,50) candidate
    where not exists (select 1 from public.risa_assessment_questions
      where assessment_id=assessment_row.id and position=candidate)
    order by candidate limit 1;
    if next_position is null then raise exception 'Question limit reached'; end if;
    insert into public.risa_assessment_questions(assessment_id,course_id,bank_id,position,kind,prompt,points)
    values(assessment_row.id,p_course,bank_row.id,next_position,bank_row.kind,bank_row.prompt,bank_row.points)
    returning id into result_id;
    return result_id;
  elsif p_action='remove_question' then
    delete from public.risa_assessment_questions
    where id=(p_payload->>'question_id')::uuid and assessment_id=assessment_row.id
    returning id into result_id;
    return result_id;
  elsif p_action='remove_assessment' then
    delete from public.risa_assessments where id=assessment_row.id;
    return assessment_row.id;
  end if;
  raise exception 'Unknown authoring operation';
end;
$$;

create function risa_internal.raams_submit(p_assessment uuid,p_answers jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  actor uuid := auth.uid();
  assessment_row public.risa_assessments%rowtype;
  result_id uuid;
  expected_count integer;
begin
  select a.* into assessment_row from public.risa_assessments a
  join public.risa_assessment_plans p on p.id=a.plan_id
  where a.id=p_assessment and p.status='published' and a.opens_at<=now() and a.closes_at>now();
  if not found or actor is null or not risa_internal.raams_learner(assessment_row.course_id)
    or risa_internal.raams_staff(assessment_row.course_id) then
    raise exception 'Assessment unavailable for submission' using errcode='42501';
  end if;
  if p_answers is null or jsonb_typeof(p_answers)<>'object' or octet_length(p_answers::text)>131072 then
    raise exception 'Invalid submission';
  end if;
  select count(*) into expected_count from public.risa_assessment_questions where assessment_id=p_assessment;
  if expected_count=0 or (select count(*) from jsonb_object_keys(p_answers))<>expected_count
    or exists (
      select 1 from public.risa_assessment_questions q where q.assessment_id=p_assessment
      and (jsonb_typeof(p_answers->q.id::text) is distinct from 'string'
        or char_length(btrim(p_answers->>q.id::text)) not between 1 and 8000)
    ) then
    raise exception 'Answer every question with valid text';
  end if;
  insert into public.risa_assessment_submissions(assessment_id,course_id,student_id,answers)
  values(p_assessment,assessment_row.course_id,actor,p_answers)
  returning id into result_id;
  return result_id;
end;
$$;
revoke all on function risa_internal.raams_author(uuid,text,jsonb),risa_internal.raams_submit(uuid,jsonb)
from public,anon,authenticated;
grant execute on function risa_internal.raams_author(uuid,text,jsonb),risa_internal.raams_submit(uuid,jsonb)
to authenticated;

create function public.risa_raams_author(p_course uuid,p_action text,p_payload jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_author(p_course,p_action,p_payload) $$;
create function public.risa_raams_submit(p_assessment uuid,p_answers jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_submit(p_assessment,p_answers) $$;
revoke all on function public.risa_raams_author(uuid,text,jsonb),public.risa_raams_submit(uuid,jsonb)
from public,anon,authenticated;
grant execute on function public.risa_raams_author(uuid,text,jsonb),public.risa_raams_submit(uuid,jsonb)
to authenticated;

create trigger risa_record_admin_mutation after insert or update or delete on public.risa_assessment_plans
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_assessments
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_question_bank
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_assessment_questions
for each row execute function risa_internal.record_admin_mutation();
notify pgrst,'reload schema';
