-- Exercises the actual migration under simulated Supabase database roles.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
declare
  learner constant uuid := '30000000-0000-4000-8000-000000000001';
  c1 constant uuid := '20000000-0000-4000-8000-000000000001';
  c2 constant uuid := '20000000-0000-4000-8000-000000000002';
  c3 constant uuid := '20000000-0000-4000-8000-000000000003';
  c4 constant uuid := '20000000-0000-4000-8000-000000000004';
begin
  if not public.risa_review_enrolment(c1, learner, 'approved') then raise exception 'approval failed'; end if;
  if public.risa_review_enrolment(c1, learner, 'declined') then raise exception 'repeat decision accepted'; end if;
  if not public.risa_review_enrolment(c2, learner, 'declined') then raise exception 'decline failed'; end if;
  if not public.risa_review_enrolment(c3, learner, 'approved') then raise exception 'completed enrolment rejected'; end if;
  if public.risa_review_enrolment(c4, learner, 'approved') then raise exception 'withdrawn enrolment accepted'; end if;
  if public.risa_review_enrolment(c4, learner, null) then raise exception 'invalid decision accepted'; end if;
  if not exists (select 1 from public.risa_enrollments where course_id = c1 and status = 'active') then raise exception 'missing enrolment'; end if;
  if exists (select 1 from public.risa_enrollments where course_id = c2) then raise exception 'decline enrolled learner'; end if;
  if not exists (select 1 from public.risa_enrollments where course_id = c3 and status = 'completed') then raise exception 'completed status changed'; end if;
  if (select count(*) from public.risa_admin_audit_events) <> 4 then raise exception 'incorrect audit count'; end if;
  if exists (select 1 from public.risa_admin_audit_events where resource_keys ? 'email' or actor_id <> auth.uid()) then raise exception 'unsafe audit data'; end if;
  begin
    delete from public.risa_admin_audit_events;
    raise exception 'audit deletion allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Force a late write failure; the earlier enrolment and its audit row must roll back.
reset role;
create function public.ci_reject_review() returns trigger language plpgsql as $$
begin
  if NEW.course_id = '20000000-0000-4000-8000-000000000005' then
    raise exception 'forced test rollback' using errcode = 'P0002';
  end if;
  return NEW;
end;
$$;
create trigger ci_reject_review before update on public.risa_enrolment_requests
for each row execute function public.ci_reject_review();
set local role authenticated;
do $$
declare
  c5 constant uuid := '20000000-0000-4000-8000-000000000005';
  learner constant uuid := '30000000-0000-4000-8000-000000000001';
begin
  begin
    perform public.risa_review_enrolment(c5, learner, 'approved');
    raise exception 'expected rollback did not happen';
  exception when no_data_found then null;
  end;
  if exists (select 1 from public.risa_enrollments where course_id = c5) then raise exception 'partial enrolment'; end if;
  if not exists (select 1 from public.risa_enrolment_requests where course_id = c5 and status = 'pending') then raise exception 'request changed'; end if;
  if (select count(*) from public.risa_admin_audit_events) <> 4 then raise exception 'partial audit'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
do $$
begin
  if exists (select 1 from public.risa_admin_audit_events) then raise exception 'learner can read audit'; end if;
  begin
    perform public.risa_review_enrolment('20000000-0000-4000-8000-000000000005', auth.uid(), 'approved');
    raise exception 'learner reviewed a request';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.risa_admin_audit_events(actor_id, resource, operation, resource_keys)
    values (auth.uid(), 'fake', 'INSERT', '{}');
    raise exception 'learner forged audit';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.risa_review_enrolment(null, null, null);
    raise exception 'anonymous RPC access';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
