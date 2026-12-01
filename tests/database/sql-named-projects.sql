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
insert into public.risa_sql_projects(owner_id,engine,slot,name,dump)
values (auth.uid(),'sqlite',1,'First','SELECT 1;'),
       (auth.uid(),'sqlite',2,'Second','SELECT 2;'),
       (auth.uid(),'mysql',1,'Native','SELECT 3;');
do $$ begin
 if (select count(*) from public.risa_sql_projects) <> 3 then raise exception 'named project count'; end if;
 begin
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values(auth.uid(),'sqlite',11,'Invalid','SELECT 1;');
  raise exception 'quota bypass';
 exception when check_violation then null; end;
 begin
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values(auth.uid(),'mysql',2,'Oversized',repeat('x',16001));
  raise exception 'size bypass';
 exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
do $$ begin
 if exists(select 1 from public.risa_sql_projects) then raise exception 'cross-owner read'; end if;
 begin
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values('10000000-0000-4000-8000-000000000001','mysql',2,'Other','SELECT 1;');
  raise exception 'cross-owner write';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$ begin
 if exists(select 1 from public.risa_sql_projects) then raise exception 'learner read'; end if;
 begin
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values(auth.uid(),'mysql',1,'Learner','SELECT 1;');
  raise exception 'learner write';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin
  perform 1 from public.risa_sql_projects;
  raise exception 'anonymous access';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
