-- RAAMS-11–15: gradebook, independent moderation and immutable release.
create table public.risa_result_reviews (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  course_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  snapshot jsonb not null check (jsonb_typeof(snapshot)='object'),
  status text not null default 'pending' check (status in ('pending','approved','returned','published')),
  proposed_by uuid not null,
  proposed_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note)<=2000),
  foreign key (plan_id,course_id) references public.risa_assessment_plans(id,course_id) on delete restrict,
  unique (plan_id,student_id),
  check ((status='pending' and reviewed_by is null and reviewed_at is null) or
    (status<>'pending' and reviewed_by is not null and reviewed_at is not null and reviewed_by<>proposed_by))
);
create table public.risa_published_results (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.risa_result_reviews(id) on delete restrict,
  plan_id uuid not null,
  course_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  plan_title text not null,
  period text not null,
  final_mark numeric(5,2) not null check (final_mark between 0 and 100),
  components jsonb not null check (jsonb_typeof(components)='array'),
  published_by uuid not null,
  published_at timestamptz not null default now(),
  foreign key (plan_id,course_id) references public.risa_assessment_plans(id,course_id) on delete restrict,
  unique (plan_id,student_id)
);
create table public.risa_reassessment_requests (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null unique references public.risa_published_results(id) on delete restrict,
  plan_id uuid not null,
  course_id uuid not null,
  student_id uuid not null references auth.users(id) on delete restrict,
  reason text not null check(char_length(btrim(reason)) between 1 and 2000),
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  decision_note text check(char_length(decision_note)<=2000),
  opens_at timestamptz,
  closes_at timestamptz,
  foreign key (plan_id,course_id) references public.risa_assessment_plans(id,course_id) on delete restrict,
  check ((status='pending' and reviewed_by is null and reviewed_at is null and opens_at is null and closes_at is null)
    or (status='declined' and reviewed_by is not null and reviewed_at is not null and opens_at is null and closes_at is null)
    or (status='approved' and reviewed_by is not null and reviewed_at is not null and opens_at is not null and closes_at>opens_at))
);
create index risa_review_course_idx on public.risa_result_reviews(course_id,plan_id);
create index risa_result_student_idx on public.risa_published_results(student_id,published_at desc);
create index risa_result_course_idx on public.risa_published_results(course_id,plan_id);
create index risa_reassessment_course_idx on public.risa_reassessment_requests(course_id,plan_id,status);
create index risa_reassessment_student_idx on public.risa_reassessment_requests(student_id);
alter table public.risa_result_reviews enable row level security;
revoke all on public.risa_result_reviews from public,anon,authenticated;
grant select on public.risa_result_reviews to authenticated;
create policy staff_read on public.risa_result_reviews for select to authenticated using(risa_internal.raams_staff(course_id));
alter table public.risa_published_results enable row level security;
revoke all on public.risa_published_results from public,anon,authenticated;
grant select on public.risa_published_results to authenticated;
create policy staff_read on public.risa_published_results for select to authenticated using(risa_internal.raams_staff(course_id));
alter table public.risa_reassessment_requests enable row level security;
revoke all on public.risa_reassessment_requests from public,anon,authenticated;
grant select on public.risa_reassessment_requests to authenticated;
create policy staff_read on public.risa_reassessment_requests for select to authenticated using(risa_internal.raams_staff(course_id));
create policy own_published_result on public.risa_published_results for select to authenticated using(student_id=auth.uid());
create policy own_reassessment_request on public.risa_reassessment_requests for select to authenticated using(student_id=auth.uid());

create function risa_internal.raams_is_admin()
returns boolean language sql stable security invoker set search_path=''
as $$ select auth.uid() is not null and exists(select 1 from public.risa_user_roles where user_id=auth.uid() and role='admin') $$;
revoke all on function risa_internal.raams_is_admin() from public,anon,authenticated;

-- Gradebook: set-based aggregates for all eligible learners, deterministic pages of 50.
create function risa_internal.raams_gradebook(p_plan uuid,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  p public.risa_assessment_plans%rowtype;
  result jsonb;
begin
  select * into p from public.risa_assessment_plans where id=p_plan and status='published';
  if not found or auth.uid() is null or not risa_internal.raams_staff(p.course_id)
    then raise exception 'Module staff required' using errcode='42501'; end if;
  if p_offset is null or p_offset<0 or p_offset>1000000 then raise exception 'Invalid page'; end if;
  with roster as (
    select distinct student_id from public.risa_enrollments where course_id=p.course_id and status in ('active','completed')
  ), components as (
    select a.id,a.weight,count(q.id) as question_count,coalesce(sum(q.points),0) as possible
    from public.risa_assessments a left join public.risa_assessment_questions q on q.assessment_id=a.id
    where a.plan_id=p.id group by a.id,a.weight
  ), marked as (
    select s.student_id,s.assessment_id,count(m.id) as marked_count,coalesce(sum(m.awarded),0) as earned
    from public.risa_assessment_submissions s
    join components c on c.id=s.assessment_id
    left join public.risa_assessment_marks m on m.submission_id=s.id
    group by s.student_id,s.assessment_id
  ), weighted as (
    select r.student_id,c.weight,m.assessment_id is not null as submitted,
      case when c.question_count>0 and m.marked_count=c.question_count then m.earned*c.weight/nullif(c.possible,0) else null end as contribution
    from roster r cross join components c left join marked m on m.student_id=r.student_id and m.assessment_id=c.id
  ), grades as (
    select student_id,count(*) filter(where submitted) as submissions,
      coalesce(sum(weight) filter(where contribution is not null),0) as covered_weight,
      case when count(*)>0 and count(contribution)=count(*) and sum(weight)=100 then round(sum(contribution),2) end as final_mark
    from weighted group by student_id
  ), rows as (
    select g.*,v.id as review_id,coalesce(v.status,'not_requested') as status
    from grades g left join public.risa_result_reviews v on v.plan_id=p.id and v.student_id=g.student_id
  ), page as (
    select * from rows order by student_id limit 50 offset p_offset
  )
  select jsonb_build_object('total', (select count(*) from roster),
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by student_id) from page),'[]'::jsonb),
    'analytics',(select jsonb_build_object('fully_marked',count(final_mark),'incomplete',count(*)-count(final_mark),
      'published',count(*) filter(where status='published'),'mean',round(avg(final_mark),2),'minimum',min(final_mark),
      'maximum',max(final_mark),'bands',jsonb_build_array(
        count(*) filter(where final_mark<25),count(*) filter(where final_mark>=25 and final_mark<50),
        count(*) filter(where final_mark>=50 and final_mark<75),count(*) filter(where final_mark>=75))) from rows))
  into result;
  return result;
end;
$$;

-- Review snapshots are generated from immutable marks, never caller-supplied percentages.
create function risa_internal.raams_request_review(p_plan uuid,p_student uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  p public.risa_assessment_plans%rowtype;
  g jsonb;
  result_id uuid;
begin
  select * into p from public.risa_assessment_plans where id=p_plan and status='published';
  if not found or auth.uid() is null or auth.uid()=p_student or not risa_internal.raams_staff(p.course_id)
    then raise exception 'Module staff required' using errcode='42501'; end if;
  if exists(select 1 from public.risa_assessments where plan_id=p.id and closes_at>clock_timestamp())
    then raise exception 'Assessment windows must close before moderation'; end if;
  g:=risa_internal.raams_grade(p.id,p_student);
  if g->>'provisional_final' is null then raise exception 'Complete marking required'; end if;
  insert into public.risa_result_reviews(plan_id,course_id,student_id,snapshot,proposed_by)
  values(p.id,p.course_id,p_student,g,auth.uid()) returning id into result_id;
  return result_id;
end;
$$;

create function risa_internal.raams_review_result(p_review uuid,p_decision text,p_note text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_result_reviews%rowtype;
  actor uuid:=auth.uid();
begin
  if not risa_internal.raams_is_admin() then raise exception 'Administrator moderator required' using errcode='42501'; end if;
  select * into v from public.risa_result_reviews where id=p_review for update;
  if not found or v.status<>'pending' or actor in (v.proposed_by,v.student_id)
    or exists(select 1 from public.risa_assessment_marks m join public.risa_assessment_submissions s on s.id=m.submission_id
      join public.risa_assessments a on a.id=s.assessment_id where a.plan_id=v.plan_id and s.student_id=v.student_id and m.marker_id=actor)
  then raise exception 'Independent moderator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','returned') or p_note is null or char_length(btrim(p_note)) not between 1 and 2000
    then raise exception 'Review decision and note required'; end if;
  update public.risa_result_reviews set status=p_decision,reviewed_by=actor,reviewed_at=now(),review_note=btrim(p_note) where id=v.id;
  return v.id;
end;
$$;

create function risa_internal.raams_publish_result(p_review uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_result_reviews%rowtype;
  p public.risa_assessment_plans%rowtype;
  result_id uuid;
begin
  if not risa_internal.raams_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  select * into v from public.risa_result_reviews where id=p_review for update;
  if not found or v.status<>'approved' or auth.uid()<>v.reviewed_by
    then raise exception 'Only the approving moderator may release' using errcode='42501'; end if;
  select * into p from public.risa_assessment_plans where id=v.plan_id;
  insert into public.risa_published_results(review_id,plan_id,course_id,student_id,plan_title,period,final_mark,components,published_by)
  values(v.id,v.plan_id,v.course_id,v.student_id,p.title,p.period,(v.snapshot->>'provisional_final')::numeric,v.snapshot->'components',auth.uid())
  returning id into result_id;
  update public.risa_result_reviews set status='published' where id=v.id;
  return result_id;
end;
$$;

create function risa_internal.raams_request_reassessment(p_result uuid,p_reason text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_published_results%rowtype;
  result_id uuid;
begin
  select * into v from public.risa_published_results where id=p_result and student_id=auth.uid();
  if not found or auth.uid() is null then raise exception 'Own published result required' using errcode='42501'; end if;
  insert into public.risa_reassessment_requests(result_id,plan_id,course_id,student_id,reason)
  values(v.id,v.plan_id,v.course_id,v.student_id,btrim(p_reason)) returning id into result_id;
  return result_id;
end;
$$;

create function risa_internal.raams_decide_reassessment(p_request uuid,p_decision text,p_payload jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v public.risa_reassessment_requests%rowtype;
  start_time timestamptz;
  end_time timestamptz;
  note text;
begin
  if not risa_internal.raams_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
  select * into v from public.risa_reassessment_requests where id=p_request for update;
  if not found or v.status<>'pending' or v.student_id=auth.uid() then raise exception 'Pending independent decision required' using errcode='42501'; end if;
  note:=btrim(p_payload->>'note');
  if p_decision is null or p_decision not in ('approved','declined') or note is null or char_length(note) not between 1 and 2000
    then raise exception 'Decision note required'; end if;
  if p_decision='approved' then
    start_time:=(p_payload->>'opens_at')::timestamp at time zone 'Africa/Johannesburg';
    end_time:=(p_payload->>'closes_at')::timestamp at time zone 'Africa/Johannesburg';
    if start_time is null or end_time is null or start_time<=clock_timestamp() or end_time<=start_time then raise exception 'Future reassessment window required'; end if;
  end if;
  update public.risa_reassessment_requests set status=p_decision,decision_note=note,reviewed_by=auth.uid(),reviewed_at=now(),
    opens_at=start_time,closes_at=end_time where id=v.id;
  return v.id;
end;
$$;

revoke all on function risa_internal.raams_gradebook(uuid,integer) from public,anon,authenticated;
grant execute on function risa_internal.raams_gradebook(uuid,integer) to authenticated;
create function public.risa_raams_gradebook(p_plan uuid,p_offset integer) returns jsonb language sql security invoker set search_path=''
as $$ select risa_internal.raams_gradebook(p_plan,p_offset) $$;
revoke all on function public.risa_raams_gradebook(uuid,integer) from public,anon,authenticated;
grant execute on function public.risa_raams_gradebook(uuid,integer) to authenticated;
revoke all on function risa_internal.raams_request_review(uuid,uuid) from public,anon,authenticated;
grant execute on function risa_internal.raams_request_review(uuid,uuid) to authenticated;
create function public.risa_raams_request_review(p_plan uuid,p_student uuid) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_request_review(p_plan,p_student) $$;
revoke all on function public.risa_raams_request_review(uuid,uuid) from public,anon,authenticated;
grant execute on function public.risa_raams_request_review(uuid,uuid) to authenticated;
revoke all on function risa_internal.raams_review_result(uuid,text,text) from public,anon,authenticated;
grant execute on function risa_internal.raams_review_result(uuid,text,text) to authenticated;
create function public.risa_raams_review_result(p_review uuid,p_decision text,p_note text) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_review_result(p_review,p_decision,p_note) $$;
revoke all on function public.risa_raams_review_result(uuid,text,text) from public,anon,authenticated;
grant execute on function public.risa_raams_review_result(uuid,text,text) to authenticated;
revoke all on function risa_internal.raams_publish_result(uuid) from public,anon,authenticated;
grant execute on function risa_internal.raams_publish_result(uuid) to authenticated;
create function public.risa_raams_publish_result(p_review uuid) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_publish_result(p_review) $$;
revoke all on function public.risa_raams_publish_result(uuid) from public,anon,authenticated;
grant execute on function public.risa_raams_publish_result(uuid) to authenticated;
revoke all on function risa_internal.raams_request_reassessment(uuid,text) from public,anon,authenticated;
grant execute on function risa_internal.raams_request_reassessment(uuid,text) to authenticated;
create function public.risa_raams_request_reassessment(p_result uuid,p_reason text) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_request_reassessment(p_result,p_reason) $$;
revoke all on function public.risa_raams_request_reassessment(uuid,text) from public,anon,authenticated;
grant execute on function public.risa_raams_request_reassessment(uuid,text) to authenticated;
revoke all on function risa_internal.raams_decide_reassessment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function risa_internal.raams_decide_reassessment(uuid,text,jsonb) to authenticated;
create function public.risa_raams_decide_reassessment(p_request uuid,p_decision text,p_payload jsonb) returns uuid language sql security invoker set search_path=''
as $$ select risa_internal.raams_decide_reassessment(p_request,p_decision,p_payload) $$;
revoke all on function public.risa_raams_decide_reassessment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.risa_raams_decide_reassessment(uuid,text,jsonb) to authenticated;
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_result_reviews
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_published_results
for each row execute function risa_internal.record_admin_mutation();
create trigger risa_record_admin_mutation after insert or update or delete on public.risa_reassessment_requests
for each row execute function risa_internal.record_admin_mutation();
notify pgrst,'reload schema';
