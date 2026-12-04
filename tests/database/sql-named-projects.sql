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
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values(auth.uid(),'mysql',2,'Oversized',repeat('x',64001));
  raise exception 'size bypass';
 exception when check_violation then null; end;
end $$;
update public.risa_sql_projects set dump=repeat('x',64000) where engine='mysql' and slot=1;
do $$ begin
 for i in 1..7 loop
  update public.risa_sql_projects set dump='SELECT '||i where engine='sqlite' and slot=1;
 end loop;
 if (select count(*) from public.risa_sql_project_revisions where engine='sqlite' and slot=1) <> 5 then raise exception 'revision retention failed'; end if;
 if not exists(select 1 from public.risa_sql_project_revisions where engine='sqlite' and slot=1 and dump='SELECT 6') then raise exception 'latest revision missing'; end if;
 begin
  delete from public.risa_sql_project_revisions where engine='sqlite';
  raise exception 'revision direct deletion allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000009',true);
do $$ begin
 if exists(select 1 from public.risa_sql_projects) then raise exception 'cross-owner read'; end if;
 if exists(select 1 from public.risa_sql_project_revisions) then raise exception 'cross-owner revision read'; end if;
 begin
  insert into public.risa_sql_projects(owner_id,engine,slot,name,dump) values('10000000-0000-4000-8000-000000000001','mysql',2,'Other','SELECT 1;');
  raise exception 'cross-owner write';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
do $$ begin
 if exists(select 1 from public.risa_sql_projects) then raise exception 'learner read'; end if;
 if exists(select 1 from public.risa_sql_project_revisions) then raise exception 'learner revision read'; end if;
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
