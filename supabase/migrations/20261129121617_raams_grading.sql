-- RAAMS-06–10. Additive: existing assessments remain untimed and manually marked.
alter table public.risa_assessments add column duration_minutes integer check (duration_minutes between 1 and 360);
alter table public.risa_question_bank drop constraint risa_question_bank_kind_check;
alter table public.risa_question_bank add constraint risa_question_bank_kind_check
check (kind in ('short','numeric','derivation','essay','code','practical'));
alter table public.risa_assessment_questions drop constraint risa_assessment_questions_kind_check;
alter table public.risa_assessment_questions add constraint risa_assessment_questions_kind_check
check (kind in ('short','numeric','derivation','essay','code','practical'));

create table public.risa_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  course_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  started_at timestamptz not null,
  deadline timestamptz not null check (deadline>started_at),
  foreign key (assessment_id,course_id) references public.risa_assessments(id,course_id) on delete restrict,
  unique (assessment_id,student_id)
);
create table public.risa_assessment_marking_rules (
  question_id uuid primary key references public.risa_assessment_questions(id) on delete cascade,
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  mode text not null check (mode in ('manual','exact','numeric')),
  expected text not null default '' check (char_length(expected)<=8000),
  tolerance numeric not null default 0 check (tolerance>=0 and tolerance<=1000000000000),
  rubric jsonb not null default '{}' check (jsonb_typeof(rubric)='object'),
  check (mode<>'manual' or expected='')
);
create table public.risa_assessment_marks (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.risa_assessment_submissions(id) on delete restrict,
  question_id uuid not null references public.risa_assessment_questions(id) on delete restrict,
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  awarded numeric not null check (awarded>=0 and awarded<=100),
  criteria jsonb not null default '{}' check (jsonb_typeof(criteria)='object'),
  feedback text not null default '' check (char_length(feedback)<=4000),
  marker_id uuid,
  method text not null check (method in ('manual','automatic')),
  marked_at timestamptz not null default now(),
  unique(submission_id,question_id),
  check ((method='manual' and marker_id is not null) or (method='automatic' and marker_id is null))
);
create index risa_attempt_student_idx on public.risa_assessment_attempts(student_id,assessment_id);
create index risa_mark_course_idx on public.risa_assessment_marks(course_id,submission_id);
create index risa_rule_course_idx on public.risa_assessment_marking_rules(course_id);
alter table public.risa_assessment_attempts enable row level security;
revoke all on public.risa_assessment_attempts from public,anon,authenticated;
grant select on public.risa_assessment_attempts to authenticated;
create policy raams_staff_read on public.risa_assessment_attempts for select to authenticated
using (risa_internal.raams_staff(course_id));
alter table public.risa_assessment_marking_rules enable row level security;
revoke all on public.risa_assessment_marking_rules from public,anon,authenticated;
grant select on public.risa_assessment_marking_rules to authenticated;
create policy raams_staff_read on public.risa_assessment_marking_rules for select to authenticated
using (risa_internal.raams_staff(course_id));
alter table public.risa_assessment_marks enable row level security;
revoke all on public.risa_assessment_marks from public,anon,authenticated;
grant select on public.risa_assessment_marks to authenticated;
create policy raams_staff_read on public.risa_assessment_marks for select to authenticated
using (risa_internal.raams_staff(course_id));
create policy raams_own_attempt on public.risa_assessment_attempts for select to authenticated
using(student_id=auth.uid());
-- Timed questions must not be available before a server-recorded attempt.
drop policy raams_learner_read on public.risa_assessment_questions;
create policy raams_learner_read on public.risa_assessment_questions for select to authenticated
using (risa_internal.raams_learner(course_id) and exists (
  select 1 from public.risa_assessments a join public.risa_assessment_plans p on p.id=a.plan_id
  where a.id=assessment_id and p.status='published' and a.opens_at<=now()
    and (a.duration_minutes is null or exists (
      select 1 from public.risa_assessment_attempts t where t.assessment_id=a.id
      and t.student_id=auth.uid()
    ))
));

create function risa_internal.raams_start(p_assessment uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  a public.risa_assessments%rowtype;
  actor uuid:=auth.uid();
  started timestamptz:=clock_timestamp();
  result_id uuid;
begin
  select a1.* into a from public.risa_assessments a1 join public.risa_assessment_plans p on p.id=a1.plan_id
  where a1.id=p_assessment and p.status='published' and a1.opens_at<=started and a1.closes_at>started;
  if not found or actor is null or a.duration_minutes is null
    or not risa_internal.raams_learner(a.course_id) or risa_internal.raams_staff(a.course_id)
    or exists(select 1 from public.risa_assessment_submissions s where s.assessment_id=p_assessment and s.student_id=actor)
  then raise exception 'Timed attempt unavailable' using errcode='42501'; end if;
  insert into public.risa_assessment_attempts(assessment_id,course_id,student_id,started_at,deadline)
  values(a.id,a.course_id,actor,started,least(a.closes_at,started+make_interval(mins=>a.duration_minutes)))
  on conflict(assessment_id,student_id) do nothing;
  select id into result_id from public.risa_assessment_attempts where assessment_id=p_assessment and student_id=actor;
  return result_id;
end;
$$;

-- A bounded decimal/scientific literal only; no expression evaluation or unit inference.
create function risa_internal.raams_number(p_value text)
returns numeric language sql immutable security invoker set search_path=''
as $$
  select case when char_length(btrim(p_value))<=64 and btrim(p_value) ~ '^[+-]?([0-9]{1,24}([.][0-9]{0,24})?|[.][0-9]{1,24})([eE][+-]?[0-9]{1,2})?$'
    then btrim(p_value)::numeric else null end
$$;

-- Validate criterion names and maximum marks; a blank rubric defaults to one criterion.
create function risa_internal.raams_valid_rubric(p_rubric jsonb,p_points integer)
returns boolean language plpgsql immutable security invoker set search_path=''
as $$
begin
  if p_rubric is null or jsonb_typeof(p_rubric)<>'object' or octet_length(p_rubric::text)>8192 then return false; end if;
  if p_rubric='{}'::jsonb then return true; end if;
  if (select count(*) from jsonb_each(p_rubric))>8 or exists(
    select 1 from jsonb_each(p_rubric) e where char_length(btrim(e.key)) not between 1 and 120
      or jsonb_typeof(e.value)<>'number' or e.value::text !~ '^[1-9][0-9]{0,2}$'
  ) then return false; end if;
  return (select sum(value::text::integer) from jsonb_each(p_rubric))=p_points;
end;
$$;

create function risa_internal.raams_configure(p_course uuid,p_action text,p_payload jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  a public.risa_assessments%rowtype;
  q public.risa_assessment_questions%rowtype;
  mode_value text;
  expected_value text;
  tolerance_value numeric;
  rubric_value jsonb;
begin
  if auth.uid() is null or not risa_internal.raams_staff(p_course) then
    raise exception 'Module staff required' using errcode='42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload)<>'object' or octet_length(p_payload::text)>32768 then raise exception 'Invalid configuration'; end if;
  -- Same module lock as the foundation authoring/publication function.
  perform 1 from public.risa_courses where id=p_course for update;
  select a1.* into a from public.risa_assessments a1 join public.risa_assessment_plans p on p.id=a1.plan_id
  where a1.id=(p_payload->>'assessment_id')::uuid and a1.course_id=p_course and p.status='draft';
  if not found then raise exception 'Draft assessment required'; end if;
  if p_action='duration' then
    update public.risa_assessments set duration_minutes=nullif(p_payload->>'minutes','')::integer where id=a.id;
    return a.id;
  end if;
  if p_action<>'rule' then raise exception 'Unknown configuration'; end if;
  select * into q from public.risa_assessment_questions where id=(p_payload->>'question_id')::uuid and assessment_id=a.id;
  if not found then raise exception 'Question unavailable'; end if;
  mode_value:=p_payload->>'mode';
  expected_value:=coalesce(p_payload->>'expected','');
  tolerance_value:=coalesce(nullif(p_payload->>'tolerance','')::numeric,0);
  rubric_value:=coalesce(p_payload->'rubric','{}'::jsonb);
  if mode_value is null or mode_value not in ('manual','exact','numeric')
    or not risa_internal.raams_valid_rubric(rubric_value,q.points)
    or (mode_value<>'manual' and rubric_value<>'{}'::jsonb)
    or (mode_value='manual' and expected_value<>'')
    or (mode_value='exact' and (q.kind not in ('short','code') or btrim(expected_value)=''))
    or (mode_value='numeric' and (q.kind<>'numeric' or risa_internal.raams_number(expected_value) is null))
  then raise exception 'Invalid marking rule'; end if;
  insert into public.risa_assessment_marking_rules(question_id,course_id,mode,expected,tolerance,rubric)
  values(q.id,p_course,mode_value,expected_value,tolerance_value,rubric_value)
  on conflict(question_id) do update set mode=excluded.mode,expected=excluded.expected,tolerance=excluded.tolerance,rubric=excluded.rubric;
  return q.id;
end;
$$;

create function risa_internal.raams_auto_mark()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  insert into public.risa_assessment_marks(submission_id,question_id,course_id,awarded,method)
  select NEW.id,q.id,NEW.course_id,
    case when rule.mode='exact' and btrim(NEW.answers->>q.id::text)=btrim(rule.expected) then q.points
      when rule.mode='numeric' and abs(risa_internal.raams_number(NEW.answers->>q.id::text)-risa_internal.raams_number(rule.expected))<=rule.tolerance then q.points
      else 0 end,'automatic'
  from public.risa_assessment_questions q join public.risa_assessment_marking_rules rule on rule.question_id=q.id
  where q.assessment_id=NEW.assessment_id and rule.mode in ('exact','numeric');
  return NEW;
end;
$$;
revoke all on function risa_internal.raams_auto_mark() from public,anon,authenticated;
create trigger raams_auto_mark after insert on public.risa_assessment_submissions
for each row execute function risa_internal.raams_auto_mark();

create function risa_internal.raams_manual_mark(p_submission uuid,p_question uuid,p_payload jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  s public.risa_assessment_submissions%rowtype;
  q public.risa_assessment_questions%rowtype;
  rule public.risa_assessment_marking_rules%rowtype;
  rubric_value jsonb;
  scores jsonb;
  result_id uuid;
  total numeric;
  actor uuid:=auth.uid();
begin
  select * into s from public.risa_assessment_submissions where id=p_submission;
  if not found or actor is null or actor=s.student_id or not risa_internal.raams_staff(s.course_id)
  then raise exception 'Authorized independent marker required' using errcode='42501'; end if;
  select * into q from public.risa_assessment_questions where id=p_question and assessment_id=s.assessment_id;
  if not found then raise exception 'Question not in submission'; end if;
  select * into rule from public.risa_assessment_marking_rules where question_id=q.id;
  if rule.mode in ('exact','numeric') then raise exception 'Automatic marks cannot be overwritten'; end if;
  rubric_value:=coalesce(nullif(rule.rubric,'{}'::jsonb),jsonb_build_object('Overall',q.points));
  scores:=p_payload->'scores';
  if scores is null or jsonb_typeof(scores)<>'object' or octet_length(scores::text)>8192
    or (select count(*) from jsonb_each(scores))<>(select count(*) from jsonb_each(rubric_value))
    or exists(select 1 from jsonb_each(scores) e where not rubric_value ? e.key or jsonb_typeof(e.value)<>'number'
      or e.value::text !~ '^[0-9]{1,3}([.][0-9]{1,2})?$')
  then raise exception 'Invalid criterion scores'; end if;
  if exists(select 1 from jsonb_each(scores) e where (e.value::text)::numeric>(rubric_value->>e.key)::numeric)
  then raise exception 'Criterion exceeds maximum'; end if;
  select sum(value::text::numeric) into total from jsonb_each(scores);
  insert into public.risa_assessment_marks(submission_id,question_id,course_id,awarded,criteria,feedback,marker_id,method)
  values(s.id,q.id,s.course_id,total,scores,coalesce(p_payload->>'feedback',''),actor,'manual')
  returning id into result_id;
  return result_id;
end;
$$;

-- Use exact published weights; incomplete components stay null, never silent zeros.
create function risa_internal.raams_grade(p_plan uuid,p_student uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  p public.risa_assessment_plans%rowtype;
  result jsonb;
begin
  select * into p from public.risa_assessment_plans where id=p_plan and status='published';
  if not found or auth.uid() is null or not risa_internal.raams_staff(p.course_id)
  then raise exception 'Module staff required' using errcode='42501'; end if;
  if not exists(select 1 from public.risa_enrollments where course_id=p.course_id and student_id=p_student and status in ('active','completed'))
  then raise exception 'Learner not enrolled' using errcode='42501'; end if;
  with components as (
    select a.id,a.title,a.weight,count(q.id) as questions,count(m.id) as marked,
      coalesce(sum(q.points),0) as possible,coalesce(sum(m.awarded),0) as earned
    from public.risa_assessments a
    left join public.risa_assessment_questions q on q.assessment_id=a.id
    left join public.risa_assessment_submissions s on s.assessment_id=a.id and s.student_id=p_student
    left join public.risa_assessment_marks m on m.submission_id=s.id and m.question_id=q.id
    where a.plan_id=p.id group by a.id,a.title,a.weight
  ), calculated as (
    select *,case when questions>0 and marked=questions then earned*weight/nullif(possible,0) else null end as contribution from components
  )
  select jsonb_build_object('components',coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'title',title,'weight',weight,'earned',case when contribution is not null then earned else null end,
    'possible',possible,'contribution',round(contribution,4),'marked',marked,'questions',questions
  ) order by title),'[]'::jsonb),'covered_weight',coalesce(sum(weight) filter(where contribution is not null),0),
  'provisional_final',case when count(*)>0 and count(contribution)=count(*) and sum(weight)=100 then round(sum(contribution),2) else null end)
  into result from calculated;
  return result;
end;
$$;
revoke all on function risa_internal.raams_start(uuid) from public,anon,authenticated;
grant execute on function risa_internal.raams_start(uuid) to authenticated;
create function public.risa_raams_start(p_assessment uuid) returns uuid
language sql security invoker set search_path=''
as $$ select risa_internal.raams_start(p_assessment) $$;
revoke all on function public.risa_raams_start(uuid) from public,anon,authenticated;
grant execute on function public.risa_raams_start(uuid) to authenticated;
revoke all on function risa_internal.raams_configure(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function risa_internal.raams_configure(uuid,text,jsonb) to authenticated;
create function public.risa_raams_configure(p_course uuid,p_action text,p_payload jsonb) returns uuid
language sql security invoker set search_path=''
as $$ select risa_internal.raams_configure(p_course,p_action,p_payload) $$;
revoke all on function public.risa_raams_configure(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.risa_raams_configure(uuid,text,jsonb) to authenticated;
revoke all on function risa_internal.raams_manual_mark(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function risa_internal.raams_manual_mark(uuid,uuid,jsonb) to authenticated;
create function public.risa_raams_manual_mark(p_submission uuid,p_question uuid,p_payload jsonb) returns uuid
language sql security invoker set search_path=''
as $$ select risa_internal.raams_manual_mark(p_submission,p_question,p_payload) $$;
revoke all on function public.risa_raams_manual_mark(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.risa_raams_manual_mark(uuid,uuid,jsonb) to authenticated;
revoke all on function risa_internal.raams_grade(uuid,uuid) from public,anon,authenticated;
grant execute on function risa_internal.raams_grade(uuid,uuid) to authenticated;
create function public.risa_raams_grade(p_plan uuid,p_student uuid) returns jsonb
language sql security invoker set search_path=''
as $$ select risa_internal.raams_grade(p_plan,p_student) $$;
revoke all on function public.risa_raams_grade(uuid,uuid) from public,anon,authenticated;
grant execute on function public.risa_raams_grade(uuid,uuid) to authenticated;
revoke all on function risa_internal.raams_number(text),risa_internal.raams_valid_rubric(jsonb,integer) from public,anon,authenticated;
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_assessment_marking_rules
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert on public.risa_assessment_marks
for each row execute function risa_internal.record_admin_mutation();

create or replace function risa_internal.raams_submit(p_assessment uuid,p_answers jsonb)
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
  where a.id=p_assessment and p.status='published' and a.opens_at<=clock_timestamp() and a.closes_at>clock_timestamp();
  if not found or actor is null or not risa_internal.raams_learner(assessment_row.course_id)
    or risa_internal.raams_staff(assessment_row.course_id) then
    raise exception 'Assessment unavailable for submission' using errcode='42501';
  end if;
  if assessment_row.duration_minutes is not null and not exists (
    select 1 from public.risa_assessment_attempts t where t.assessment_id=p_assessment
    and t.student_id=actor and t.deadline>clock_timestamp()
  ) then raise exception 'Timed attempt expired or not started' using errcode='42501'; end if;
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
  insert into public.risa_assessment_submissions(assessment_id,course_id,student_id,answers,submitted_at)
  values(p_assessment,assessment_row.course_id,actor,p_answers,clock_timestamp())
  returning id into result_id;
  return result_id;
end;
$$;

notify pgrst,'reload schema';
