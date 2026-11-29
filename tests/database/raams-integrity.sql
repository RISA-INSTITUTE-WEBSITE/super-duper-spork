-- Exercise actual grading migration under synthetic roles, including legacy untimed coverage.
begin;
insert into public.risa_lecturer_assignments values ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
insert into public.risa_enrollments values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','active');
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare
  c constant uuid:='20000000-0000-4000-8000-000000000001';
  p uuid; a uuid; q1 uuid; q2 uuid; b uuid;
begin
  p:=public.risa_raams_author(c,'create_plan','{"title":"Timed fixture","period":"CI2"}');
  a:=public.risa_raams_author(c,'create_assessment',jsonb_build_object('plan_id',p,'title','Timed test','kind','exam','weight',100,
    'opens_at',to_char(now() at time zone 'Africa/Johannesburg'-interval '1 hour','YYYY-MM-DD"T"HH24:MI'),
    'closes_at',to_char(now() at time zone 'Africa/Johannesburg'+interval '1 hour','YYYY-MM-DD"T"HH24:MI')));
  b:=public.risa_raams_author(c,'create_question','{"topic":"Science","difficulty":"introductory","kind":"numeric","prompt":"Compute 2+2","points":5}');
  q1:=public.risa_raams_author(c,'attach_question',jsonb_build_object('plan_id',p,'assessment_id',a,'bank_id',b));
  b:=public.risa_raams_author(c,'create_question','{"topic":"Science","difficulty":"introductory","kind":"practical","prompt":"Report evidence","points":5}');
  q2:=public.risa_raams_author(c,'attach_question',jsonb_build_object('plan_id',p,'assessment_id',a,'bank_id',b));
  perform public.risa_raams_configure(c,'duration',jsonb_build_object('assessment_id',a,'minutes','30'));
  perform public.risa_raams_configure(c,'rule',jsonb_build_object('assessment_id',a,'question_id',q1,'mode','numeric','expected','4','tolerance','0.1'));
  perform public.risa_raams_configure(c,'rule',jsonb_build_object('assessment_id',a,'question_id',q2,'mode','manual','rubric','{"Method":2,"Evidence":3}'::jsonb));
  perform public.risa_raams_author(c,'publish_plan',jsonb_build_object('plan_id',p));
  begin
    perform public.risa_raams_configure(c,'duration',jsonb_build_object('assessment_id',a,'minutes','60'));
    raise exception 'Frozen plan changed' using errcode='P0002';
  exception when raise_exception then null; end;
  perform set_config('grading.plan',p::text,true);
  perform set_config('grading.assessment',a::text,true);
  perform set_config('grading.q1',q1::text,true);
  perform set_config('grading.q2',q2::text,true);
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
declare
  a uuid:=current_setting('grading.assessment')::uuid;
  attempt uuid; saved uuid;
  answers jsonb:=jsonb_build_object(current_setting('grading.q1'),'4.05',current_setting('grading.q2'),'Observation and method');
begin
  if exists(select 1 from public.risa_assessment_questions where assessment_id=a) then raise exception 'Timed questions exposed before start'; end if;
  if exists(select 1 from public.risa_assessment_marking_rules) then raise exception 'Marking key exposed'; end if;
  begin
    perform public.risa_raams_attested_submit(a,answers,true);
    raise exception 'Accepted before attempt';
  exception when insufficient_privilege then null; end;
  attempt:=public.risa_raams_start(a);
  if attempt is distinct from public.risa_raams_start(a) then raise exception 'Attempt reset'; end if;
  if (select count(*) from public.risa_assessment_questions where assessment_id=a)<>2 then raise exception 'Timed questions unavailable'; end if;
  begin
    perform public.risa_raams_submit(a,answers);
    raise exception 'Legacy RPC bypassed declaration';
  exception when insufficient_privilege then null; end;
  begin
    perform public.risa_raams_attested_submit(a,answers,false);
    raise exception 'False declaration accepted';
  exception when insufficient_privilege then null; end;
  saved:=public.risa_raams_attested_submit(a,answers,true);
  perform set_config('grading.submission',saved::text,true);
  if exists(select 1 from public.risa_assessment_marks) then raise exception 'Provisional marks exposed'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare
  s uuid:=current_setting('grading.submission')::uuid;
  q uuid:=current_setting('grading.q2')::uuid;
  p uuid:=current_setting('grading.plan')::uuid;
  learner constant uuid:='30000000-0000-4000-8000-000000000001';
  grade jsonb;
begin
  if (select awarded from public.risa_assessment_marks where submission_id=s and method='automatic') is distinct from 5::numeric then raise exception 'Numerical tolerance failed'; end if;
  grade:=public.risa_raams_grade(p,learner);
  if grade->>'provisional_final' is not null then raise exception 'Incomplete grade treated as complete'; end if;
  begin
    perform public.risa_raams_manual_mark(s,q,'{"scores":{"Method":3,"Evidence":3}}');
    raise exception 'Excess criterion accepted' using errcode='P0002';
  exception when raise_exception then null; end;
  perform public.risa_raams_manual_mark(s,q,'{"scores":{"Method":2,"Evidence":2},"feedback":"Good evidence"}');
  grade:=public.risa_raams_grade(p,learner);
  if (grade->>'provisional_final')::numeric is distinct from 90::numeric then raise exception 'Weighted grade incorrect: %',grade; end if;
  begin
    perform public.risa_raams_manual_mark(s,q,'{"scores":{"Method":0,"Evidence":0}}');
    raise exception 'Mark overwritten';
  exception when unique_violation then null; end;
end;
$$;
-- Recheck expiry on a second enrolled learner without touching hosted data.
reset role;
insert into public.risa_enrollments values ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','active');
insert into public.risa_assessment_attempts(assessment_id,course_id,student_id,started_at,deadline)
values(current_setting('grading.assessment')::uuid,'20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002',now()-interval '2 minutes',now()-interval '1 minute');
set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
do $$
begin
  begin
    perform public.risa_raams_attested_submit(current_setting('grading.assessment')::uuid,jsonb_build_object(current_setting('grading.q1'),'4',current_setting('grading.q2'),'late'),true);
    raise exception 'Late attempt accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.risa_raams_grade(current_setting('grading.plan')::uuid,auth.uid());
    raise exception 'Student accessed provisional grade';
  exception when insufficient_privilege then null; end;
end;
$$;

-- Finish the fixture assessment window without sleeping.
reset role;
update public.risa_assessments set closes_at=clock_timestamp()-interval '1 minute' where id=current_setting('grading.assessment')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare
  p uuid:=current_setting('grading.plan')::uuid;
  learner constant uuid:='30000000-0000-4000-8000-000000000001';
  data jsonb;
  review uuid;
begin
  data:=public.risa_raams_gradebook(p,0);
  if (data->>'total')::integer<>2 or (data->'analytics'->>'fully_marked')::integer<>1
    or (data->'analytics'->>'mean')::numeric<>90 then raise exception 'Gradebook aggregates incorrect: %',data; end if;
  if jsonb_array_length(public.risa_raams_gradebook(p,50)->'rows')<>0 then raise exception 'Pagination incorrect'; end if;
  begin
    perform public.risa_raams_request_review(p,'30000000-0000-4000-8000-000000000002');
    raise exception 'Incomplete review accepted' using errcode='P0002';
  exception when raise_exception then null; end;
  review:=public.risa_raams_request_review(p,learner);
  perform set_config('results.review',review::text,true);
  begin
    perform public.risa_raams_review_result(review,'approved','self approval');
    raise exception 'Lecturer approved own review';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare v uuid:=current_setting('results.review')::uuid;
begin
  begin
    perform public.risa_raams_publish_result(v);
    raise exception 'Unapproved release';
  exception when insufficient_privilege then null; end;
  perform public.risa_raams_review_result(v,'approved','Verified mark snapshot');
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if exists(select 1 from public.risa_result_reviews) or exists(select 1 from public.risa_published_results)
  then raise exception 'Unreleased result visible'; end if;
  begin
    perform public.risa_raams_gradebook(current_setting('grading.plan')::uuid,0);
    raise exception 'Learner read gradebook';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select set_config('results.published',public.risa_raams_publish_result(current_setting('results.review')::uuid)::text,true);
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
declare
  result_id uuid:=current_setting('results.published')::uuid;
begin
  if (select final_mark from public.risa_published_results where id=result_id) is distinct from 90::numeric
    then raise exception 'Published result incorrect'; end if;
  perform set_config('results.request',public.risa_raams_request_reassessment(result_id,'Request supplementary consideration')::text,true);
  begin
    update public.risa_published_results set final_mark=100;
    raise exception 'Released result editable';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists(select 1 from public.risa_published_results) or exists(select 1 from public.risa_reassessment_requests)
    then raise exception 'Other learner records exposed'; end if;
  begin
    perform public.risa_raams_request_reassessment(current_setting('results.published')::uuid,'forged');
    raise exception 'Other learner requested reassessment';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.risa_raams_decide_reassessment(current_setting('results.request')::uuid,'approved',
  jsonb_build_object('note','Approved scheduling only',
    'opens_at',to_char(now() at time zone 'Africa/Johannesburg'+interval '1 day','YYYY-MM-DD"T"HH24:MI'),
    'closes_at',to_char(now() at time zone 'Africa/Johannesburg'+interval '2 days','YYYY-MM-DD"T"HH24:MI')));
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select status from public.risa_reassessment_requests where id=current_setting('results.request')::uuid)<>'approved' then raise exception 'Decision unavailable'; end if;
  if (select final_mark from public.risa_published_results where id=current_setting('results.published')::uuid) is distinct from 90::numeric then raise exception 'Reassessment changed result'; end if;
end;
$$;

-- RAAMS-16–19 tests on the released synthetic result.
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
declare v uuid:=current_setting('results.published')::uuid;
  a uuid:=current_setting('grading.assessment')::uuid;
  appeal uuid;
begin
  if not exists(select 1 from public.risa_assessment_submissions where id=current_setting('grading.submission')::uuid and integrity_attested and integrity_digest ~ '^[a-f0-9]{64}$')
    then raise exception 'Receipt missing'; end if;
  if (select final_mark from public.risa_current_results where id=v) is distinct from 90::numeric then raise exception 'Current result incorrect'; end if;
  begin
    perform public.risa_raams_appeal(v,'20000000-0000-4000-8000-000000000002','Wrong component');
    raise exception 'Forged component accepted' using errcode='P0002';
  exception when raise_exception then null; end;
  appeal:=public.risa_raams_appeal(v,a,'Please check the evidence score');
  perform set_config('integrity.appeal',appeal::text,true);
  if exists(select 1 from public.risa_result_appeals) then raise exception 'Staff proposal table exposed'; end if;
  if jsonb_array_length(public.risa_raams_my_appeals())<>1 then raise exception 'Own appeal unavailable'; end if;
  begin
    perform public.risa_raams_propose_amendment(appeal,10,'forged');
    raise exception 'Learner proposed own correction';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare v uuid:=current_setting('integrity.appeal')::uuid;
begin
  begin
    perform public.risa_raams_propose_amendment(v,11,'Excess marks');
    raise exception 'Excess correction accepted' using errcode='P0002';
  exception when raise_exception then null; end;
  perform public.risa_raams_propose_amendment(v,10,'Evidence supports an additional mark');
end;
$$;
-- Even a staff member with admin privileges must not approve their own proposal.
reset role;
insert into public.risa_user_roles(user_id,role) values('50000000-0000-4000-8000-000000000001','admin');
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
begin
  begin
    perform public.risa_raams_decide_appeal(current_setting('integrity.appeal')::uuid,'approve','Conflicted decision');
    raise exception 'Conflicted administrator approved own proposal';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists(select 1 from public.risa_current_results) or jsonb_array_length(public.risa_raams_my_appeals())<>0
    then raise exception 'Other learner academic records exposed'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select final_mark from public.risa_current_results) is distinct from 90::numeric
    or exists(select 1 from public.risa_result_amendments) then raise exception 'Unapproved correction leaked'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.risa_raams_decide_appeal(current_setting('integrity.appeal')::uuid,'approve','Independent evidence review');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select final_mark from public.risa_current_results) is distinct from 100::numeric
    or (select final_mark from public.risa_published_results) is distinct from 90::numeric
    or (select version from public.risa_current_results)<>2
    then raise exception 'Correction or preservation failed'; end if;
  begin
    update public.risa_result_amendments set final_mark=0;
    raise exception 'Amendment editable';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.risa_raams_my_appeals();
    raise exception 'Anonymous appeal API permitted';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
