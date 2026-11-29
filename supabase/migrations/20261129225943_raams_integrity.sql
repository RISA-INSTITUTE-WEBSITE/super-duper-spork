-- RAAMS-16–19: released-result versions, appeals, integrity receipts and isolation.
-- Existing assessments retain legacy compatibility; newly created assessments require declaration.
alter table public.risa_assessments add column integrity_required boolean not null default false;
alter table public.risa_assessments alter column integrity_required set default true;
alter table public.risa_assessment_submissions add column integrity_attested boolean not null default false;
alter table public.risa_assessment_submissions add column integrity_digest text;
create function risa_internal.raams_receipt()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
  NEW.integrity_digest:=encode(sha256(convert_to(jsonb_build_object(
    'submission',NEW.id,'assessment',NEW.assessment_id,'learner',NEW.student_id,
    'answers',NEW.answers,'attested',NEW.integrity_attested
  )::text,'UTF8')),'hex');
  return NEW;
end;
$$;
revoke all on function risa_internal.raams_receipt() from public,anon,authenticated;
create trigger raams_receipt before insert on public.risa_assessment_submissions
for each row execute function risa_internal.raams_receipt();
-- Legacy rows have no retroactive declaration or receipt.
alter table public.risa_assessment_submissions add constraint risa_receipt_format
check(integrity_digest is null or integrity_digest ~ '^[a-f0-9]{64}$');

create function risa_internal.raams_submit_core(p_assessment uuid,p_answers jsonb,p_attested boolean)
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
  if assessment_row.integrity_required and p_attested is distinct from true then
    raise exception 'Academic integrity declaration required' using errcode='42501';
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
  insert into public.risa_assessment_submissions(assessment_id,course_id,student_id,answers,submitted_at,integrity_attested)
  values(p_assessment,assessment_row.course_id,actor,p_answers,clock_timestamp(),coalesce(p_attested,false))
  returning id into result_id;
  return result_id;
end;
$$;

revoke all on function risa_internal.raams_submit_core(uuid,jsonb,boolean) from public,anon,authenticated;
create or replace function risa_internal.raams_submit(p_assessment uuid,p_answers jsonb)
returns uuid language sql security definer set search_path=''
as $$ select risa_internal.raams_submit_core(p_assessment,p_answers,false) $$;
create function risa_internal.raams_attested_submit(p_assessment uuid,p_answers jsonb,p_attested boolean)
returns uuid language plpgsql security definer set search_path=''
as $$
begin
  if p_attested is distinct from true then raise exception 'Declaration required' using errcode='42501'; end if;
  return risa_internal.raams_submit_core(p_assessment,p_answers,true);
end;
$$;

create table public.risa_result_appeals (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null unique references public.risa_published_results(id) on delete restrict,
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  plan_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  assessment_id uuid not null references public.risa_assessments(id) on delete restrict,
  reason text not null check(char_length(btrim(reason)) between 1 and 2000),
  status text not null default 'pending' check(status in ('pending','proposed','corrected','dismissed')),
  created_at timestamptz not null default now(),
  proposed_earned numeric(8,2) check(proposed_earned>=0),
  proposed_by uuid,
  proposed_at timestamptz,
  proposal_note text check(char_length(proposal_note)<=2000),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text check(char_length(decision_note)<=2000),
  foreign key(plan_id,course_id) references public.risa_assessment_plans(id,course_id) on delete restrict,
  check((status in ('pending','proposed') and decided_by is null and decided_at is null)
    or (status in ('corrected','dismissed') and decided_by is not null and decided_at is not null)),
  check((proposed_by is null and proposed_earned is null and proposed_at is null and proposal_note is null)
    or (proposed_by is not null and proposed_earned is not null and proposed_at is not null and proposal_note is not null))
);
create table public.risa_result_amendments (
  id uuid primary key default gen_random_uuid(),
  appeal_id uuid not null unique references public.risa_result_appeals(id) on delete restrict,
  result_id uuid not null unique references public.risa_published_results(id) on delete restrict,
  course_id uuid not null references public.risa_courses(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete restrict,
  final_mark numeric(5,2) not null check(final_mark between 0 and 100),
  components jsonb not null check(jsonb_typeof(components)='array'),
  approved_by uuid not null,
  approved_at timestamptz not null default now()
);
create index risa_appeal_plan_idx on public.risa_result_appeals(course_id,plan_id,status);
create index risa_appeal_student_idx on public.risa_result_appeals(student_id);
create index risa_amendment_student_idx on public.risa_result_amendments(student_id);
alter table public.risa_result_appeals enable row level security;
revoke all on public.risa_result_appeals from public,anon,authenticated;
grant select on public.risa_result_appeals to authenticated;
create policy staff_read on public.risa_result_appeals for select to authenticated using(risa_internal.raams_staff(course_id));
create policy learner_read on public.risa_result_appeals for select to authenticated using(student_id=auth.uid());
alter table public.risa_result_amendments enable row level security;
revoke all on public.risa_result_amendments from public,anon,authenticated;
grant select on public.risa_result_amendments to authenticated;
create policy staff_read on public.risa_result_amendments for select to authenticated using(risa_internal.raams_staff(course_id));
create policy learner_read on public.risa_result_amendments for select to authenticated using(student_id=auth.uid());
-- Pending proposal details are staff-only: learner access uses a safe projection below.
drop policy learner_read on public.risa_result_appeals;
create view public.risa_current_results with (security_invoker=true) as
select r.id,r.course_id,r.plan_id,r.student_id,r.plan_title,r.period,
  coalesce(a.final_mark,r.final_mark) as final_mark,
  coalesce(a.components,r.components) as components,r.published_at,
  r.final_mark as original_final_mark,a.approved_at as amended_at,
  case when a.id is null then 1 else 2 end as version
from public.risa_published_results r left join public.risa_result_amendments a on a.result_id=r.id;
revoke all on public.risa_current_results from public,anon,authenticated;
grant select on public.risa_current_results to authenticated;

create function risa_internal.raams_my_appeals()
returns jsonb language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'result_id',result_id,
    'assessment_id',assessment_id,'status',status,'reason',reason,
    'decision_note',decision_note,'created_at',created_at) order by created_at desc),'[]'::jsonb)
  from (select * from public.risa_result_appeals where student_id=auth.uid() and auth.uid() is not null
    order by created_at desc limit 100) own_appeals
$$;
create function risa_internal.raams_appeal(p_result uuid,p_assessment uuid,p_reason text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_published_results%rowtype;
  result_id uuid;
begin
  select * into v from public.risa_published_results where id=p_result and student_id=auth.uid();
  if not found or auth.uid() is null then raise exception 'Own released result required' using errcode='42501'; end if;
  if not exists(select 1 from jsonb_array_elements(v.components) c where c->>'id'=p_assessment::text)
    then raise exception 'Assessment is not in this result'; end if;
  insert into public.risa_result_appeals(result_id,course_id,plan_id,student_id,assessment_id,reason)
  values(v.id,v.course_id,v.plan_id,v.student_id,p_assessment,btrim(p_reason)) returning id into result_id;
  return result_id;
end;
$$;
create function risa_internal.raams_propose_amendment(p_appeal uuid,p_earned numeric,p_note text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_result_appeals%rowtype;
  component jsonb;
begin
  select * into v from public.risa_result_appeals where id=p_appeal for update;
  if not found or auth.uid() is null or auth.uid()=v.student_id or not risa_internal.raams_staff(v.course_id)
    then raise exception 'Module staff required' using errcode='42501'; end if;
  if v.status<>'pending' then raise exception 'Pending appeal required'; end if;
  select c into component from public.risa_published_results r cross join lateral jsonb_array_elements(r.components) c
  where r.id=v.result_id and c->>'id'=v.assessment_id::text;
  if not found or p_earned is null or p_earned::text !~ '^[0-9]{1,5}([.][0-9]{1,2})?$'
    or p_earned<0 or p_earned>(component->>'possible')::numeric
    or p_earned=(component->>'earned')::numeric
    or p_note is null or char_length(btrim(p_note)) not between 1 and 2000
    then raise exception 'Valid changed component mark and evidence note required'; end if;
  update public.risa_result_appeals set status='proposed',proposed_earned=p_earned,proposed_by=auth.uid(),
    proposed_at=now(),proposal_note=btrim(p_note) where id=v.id;
  return v.id;
end;
$$;
create function risa_internal.raams_decide_appeal(p_appeal uuid,p_decision text,p_note text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_result_appeals%rowtype;
  original public.risa_published_results%rowtype;
  corrected jsonb;
  calculated numeric;
  actor uuid:=auth.uid();
begin
  if not risa_internal.raams_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  select * into v from public.risa_result_appeals where id=p_appeal for update;
  if not found or v.status not in ('pending','proposed') or actor=v.student_id or actor=v.proposed_by
    or exists(select 1 from public.risa_assessment_marks m join public.risa_assessment_submissions s on s.id=m.submission_id
      join public.risa_assessments a on a.id=s.assessment_id
      where a.plan_id=v.plan_id and s.student_id=v.student_id and m.marker_id=actor)
    then raise exception 'Independent administrator decision required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approve','dismiss') or p_note is null
    or char_length(btrim(p_note)) not between 1 and 2000 then raise exception 'Decision note required'; end if;
  if p_decision='approve' then
    if v.status<>'proposed' then raise exception 'Correction proposal required'; end if;
    select * into original from public.risa_published_results where id=v.result_id;
    -- Recalculate each weighted contribution from original denominators, then round final once.
    with entries as (
      select c,ord,case when c->>'id'=v.assessment_id::text then v.proposed_earned else (c->>'earned')::numeric end as earned,
        (c->>'possible')::numeric as possible,(c->>'weight')::numeric as weight
      from jsonb_array_elements(original.components) with ordinality as x(c,ord)
    )
    select jsonb_agg(jsonb_set(jsonb_set(c,'{earned}',to_jsonb(earned)),'{contribution}',to_jsonb(round(earned*weight/possible,4))) order by ord),
      round(sum(earned*weight/possible),2) into corrected,calculated from entries;
    insert into public.risa_result_amendments(appeal_id,result_id,course_id,student_id,final_mark,components,approved_by)
    values(v.id,v.result_id,v.course_id,v.student_id,calculated,corrected,actor);
  end if;
  update public.risa_result_appeals set status=case when p_decision='approve' then 'corrected' else 'dismissed' end,
    decided_by=actor,decided_at=now(),decision_note=btrim(p_note) where id=v.id;
  return v.id;
end;
$$;
revoke all on function risa_internal.raams_attested_submit(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function risa_internal.raams_attested_submit(uuid,jsonb,boolean) to authenticated;
create function public.risa_raams_attested_submit(p_assessment uuid,p_answers jsonb,p_attested boolean) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_attested_submit(p_assessment,p_answers,p_attested) $$;
revoke all on function public.risa_raams_attested_submit(uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.risa_raams_attested_submit(uuid,jsonb,boolean) to authenticated;
revoke all on function risa_internal.raams_my_appeals() from public,anon,authenticated;
grant execute on function risa_internal.raams_my_appeals() to authenticated;
create function public.risa_raams_my_appeals() returns jsonb language sql security invoker set search_path=''
as $$ select risa_internal.raams_my_appeals() $$;
revoke all on function public.risa_raams_my_appeals() from public,anon,authenticated;
grant execute on function public.risa_raams_my_appeals() to authenticated;
revoke all on function risa_internal.raams_appeal(uuid,uuid,text) from public,anon,authenticated;
grant execute on function risa_internal.raams_appeal(uuid,uuid,text) to authenticated;
create function public.risa_raams_appeal(p_result uuid,p_assessment uuid,p_reason text) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_appeal(p_result,p_assessment,p_reason) $$;
revoke all on function public.risa_raams_appeal(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.risa_raams_appeal(uuid,uuid,text) to authenticated;
revoke all on function risa_internal.raams_propose_amendment(uuid,numeric,text) from public,anon,authenticated;
grant execute on function risa_internal.raams_propose_amendment(uuid,numeric,text) to authenticated;
create function public.risa_raams_propose_amendment(p_appeal uuid,p_earned numeric,p_note text) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_propose_amendment(p_appeal,p_earned,p_note) $$;
revoke all on function public.risa_raams_propose_amendment(uuid,numeric,text) from public,anon,authenticated;
grant execute on function public.risa_raams_propose_amendment(uuid,numeric,text) to authenticated;
revoke all on function risa_internal.raams_decide_appeal(uuid,text,text) from public,anon,authenticated;
grant execute on function risa_internal.raams_decide_appeal(uuid,text,text) to authenticated;
create function public.risa_raams_decide_appeal(p_appeal uuid,p_decision text,p_note text) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_decide_appeal(p_appeal,p_decision,p_note) $$;
revoke all on function public.risa_raams_decide_appeal(uuid,text,text) from public,anon,authenticated;
grant execute on function public.risa_raams_decide_appeal(uuid,text,text) to authenticated;
create trigger risa_record_admin_mutation after insert or update on public.risa_result_appeals
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert on public.risa_result_amendments
for each row execute function risa_internal.record_admin_mutation();
notify pgrst,'reload schema';
