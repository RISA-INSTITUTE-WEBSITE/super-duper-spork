-- Execute the real migration using the isolated fixture, never hosted student records.
begin;
insert into public.risa_lecturer_assignments values ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001');
insert into public.risa_enrollments values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','active');
set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
declare
  c constant uuid := '20000000-0000-4000-8000-000000000001';
  p uuid; a uuid; b uuid; q uuid; future_a uuid;
begin
  begin
    perform public.risa_raams_author('20000000-0000-4000-8000-000000000002','create_plan','{"title":"wrong","period":"wrong"}');
    raise exception 'cross-module write accepted';
  exception when insufficient_privilege then null;
  end;
  p:=public.risa_raams_author(c,'create_plan','{"title":"Fixture plan","period":"CI"}');
  perform set_config('raams.plan',p::text,true);
  a:=public.risa_raams_author(c,'create_assessment',jsonb_build_object(
    'plan_id',p,'title','Fixture test','kind','test','weight',60,
    'opens_at',to_char(now() at time zone 'Africa/Johannesburg' - interval '1 hour','YYYY-MM-DD"T"HH24:MI'),
    'closes_at',to_char(now() at time zone 'Africa/Johannesburg' + interval '1 hour','YYYY-MM-DD"T"HH24:MI')));
  perform set_config('raams.assessment',a::text,true);
  b:=public.risa_raams_author(c,'create_question','{"topic":"Mechanics","difficulty":"introductory","kind":"short","prompt":"Explain motion","marking_guidance":"SECRET rubric","points":10}');
  q:=public.risa_raams_author(c,'attach_question',jsonb_build_object('plan_id',p,'assessment_id',a,'bank_id',b));
  perform set_config('raams.question',q::text,true);
  begin
    perform public.risa_raams_author(c,'publish_plan',jsonb_build_object('plan_id',p));
    raise exception 'incorrect weighting published' using errcode='P0002';
  exception when raise_exception then null;
  end;
  future_a:=public.risa_raams_author(c,'create_assessment',jsonb_build_object(
    'plan_id',p,'title','Future test','kind','test','weight',40,
    'opens_at',to_char(now() at time zone 'Africa/Johannesburg' + interval '1 day','YYYY-MM-DD"T"HH24:MI'),
    'closes_at',to_char(now() at time zone 'Africa/Johannesburg' + interval '2 days','YYYY-MM-DD"T"HH24:MI')));
  perform set_config('raams.future',future_a::text,true);
  perform public.risa_raams_author(c,'attach_question',jsonb_build_object('plan_id',p,'assessment_id',future_a,'bank_id',b));
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if exists(select 1 from public.risa_assessment_plans) then raise exception 'draft exposed'; end if;
  if exists(select 1 from public.risa_question_bank) then raise exception 'answer key exposed'; end if;
  begin
    perform public.risa_raams_author('20000000-0000-4000-8000-000000000001','create_plan','{}');
    raise exception 'student authored plan';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
begin
  perform public.risa_raams_author('20000000-0000-4000-8000-000000000001','publish_plan',jsonb_build_object('plan_id',current_setting('raams.plan')));
  begin
    perform public.risa_raams_author('20000000-0000-4000-8000-000000000001','remove_plan',jsonb_build_object('plan_id',current_setting('raams.plan')));
    raise exception 'published plan altered' using errcode='P0002';
  exception when raise_exception then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
declare
  a uuid := current_setting('raams.assessment')::uuid;
  q text := current_setting('raams.question');
begin
  if (select count(*) from public.risa_assessment_plans)<>1 then raise exception 'published plan not visible'; end if;
  if (select count(*) from public.risa_assessment_questions)<>1 then raise exception 'future questions leaked'; end if;
  if exists(select 1 from public.risa_question_bank) then raise exception 'bank leaked'; end if;
  begin
    perform public.risa_raams_attested_submit(a,'{}',true);
    raise exception 'empty submission accepted' using errcode='P0002';
  exception when raise_exception then null;
  end;
  begin
    perform public.risa_raams_attested_submit(current_setting('raams.future')::uuid,jsonb_build_object(q,'answer'),true);
    raise exception 'early submission accepted';
  exception when insufficient_privilege then null;
  end;
  perform public.risa_raams_attested_submit(a,jsonb_build_object(q,'A valid answer'),true);
  begin
    perform public.risa_raams_attested_submit(a,jsonb_build_object(q,'second'),true);
    raise exception 'duplicate submission accepted';
  exception when unique_violation then null;
  end;
  begin
    update public.risa_assessment_submissions set answers='{}';
    raise exception 'submission tampering allowed';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.risa_assessment_submissions)<>1 then raise exception 'own submission unavailable'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
do $$
begin
  if exists(select 1 from public.risa_assessment_plans) or exists(select 1 from public.risa_assessment_submissions)
  then raise exception 'non-enrolled learner saw records'; end if;
end;
$$;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
do $$
begin
  if (select count(*) from public.risa_assessment_submissions)<>1 then raise exception 'assigned lecturer cannot review'; end if;
end;
$$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.risa_raams_attested_submit(null,'{}',true);
    raise exception 'anonymous RPC accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
