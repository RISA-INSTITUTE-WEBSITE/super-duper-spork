begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
declare
  a constant uuid := '40000000-0000-4000-8000-000000000001';
  b constant uuid := '40000000-0000-4000-8000-000000000002';
begin
  if not public.risa_change_lab_slot(a, false) then raise exception 'reserve failed'; end if;
  if public.risa_change_lab_slot(b, false) then raise exception 'second slot allowed'; end if;
  if public.risa_change_lab_slot(b, true) then raise exception 'wrong lease released'; end if;
  if not public.risa_change_lab_slot(a, true) then raise exception 'release failed'; end if;
  if not public.risa_change_lab_slot(b, false) then raise exception 'new reservation failed'; end if;
  begin
    delete from risa_internal.lab_slots;
    raise exception 'direct mutation allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
update risa_internal.lab_slots set expires_at = now() - interval '1 second';
set local role authenticated;
do $$
begin
  if not public.risa_change_lab_slot('40000000-0000-4000-8000-000000000001', false) then
    raise exception 'expired reservation did not release capacity';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
do $$
begin
  begin
    perform public.risa_change_lab_slot('40000000-0000-4000-8000-000000000003', false);
    raise exception 'learner allocated a slot';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.risa_change_lab_slot(null, false);
    raise exception 'anonymous reservation allowed';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
