-- Disposable database: exercise the deployed policy and shared reservation.
begin;
insert into auth.users(id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000009')
on conflict do nothing;
insert into public.risa_user_roles(user_id,role)
values ('10000000-0000-4000-8000-000000000009','admin')
on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
insert into public.risa_sql_project_backups(owner_id,dump) values (auth.uid(),'SELECT 1;');
do $$
declare a constant uuid := '40000000-0000-4000-8000-000000000001';
        b constant uuid := '40000000-0000-4000-8000-000000000002';
begin
  if (select count(*) from public.risa_sql_project_backups) <> 1 then
    raise exception 'owner read denied';
  end if;
  if not public.risa_reserve_sql_slot(a) then raise exception 'SQL reservation failed'; end if;
  if public.risa_change_lab_slot(b,false) then raise exception 'Linux reservation overlapped SQL'; end if;
  if not public.risa_change_lab_slot(a,true) then raise exception 'SQL reservation release failed'; end if;
  if not public.risa_change_lab_slot(b,false) then raise exception 'Linux reservation failed'; end if;
  if public.risa_reserve_sql_slot(a) then raise exception 'SQL reservation overlapped Linux'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
do $$
begin
  if exists(select 1 from public.risa_sql_project_backups) then raise exception 'cross-owner read'; end if;
  begin
    insert into public.risa_sql_project_backups(owner_id,dump)
    values ('10000000-0000-4000-8000-000000000001','SELECT 2;');
    raise exception 'cross-owner write';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$
begin
  if exists(select 1 from public.risa_sql_project_backups) then raise exception 'learner read'; end if;
  begin
    insert into public.risa_sql_project_backups(owner_id,dump) values (auth.uid(),'SELECT 3;');
    raise exception 'learner write';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.risa_reserve_sql_slot('40000000-0000-4000-8000-000000000003');
    raise exception 'learner reservation';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.risa_sql_project_backups;
    raise exception 'anonymous read';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.risa_reserve_sql_slot(null);
    raise exception 'anonymous reservation';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
