-- Extend native dump sizes; preserve the tighter SQLite runtime limit.
alter table public.risa_sql_projects drop constraint risa_sql_projects_dump_check;
alter table public.risa_sql_projects add constraint risa_sql_projects_dump_check
check (octet_length(dump) between 1 and case when engine='sqlite' then 16000 else 64000 end);

-- Keep the five most recent previous revisions per named slot. The project
-- row is locked by UPDATE, which serializes concurrent edits to the same slot.
create table public.risa_sql_project_revisions (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  engine text not null,
  slot smallint not null,
  name text not null,
  dump text not null check (octet_length(dump) between 1 and 64000),
  saved_at timestamptz not null,
  foreign key(owner_id,engine,slot)
    references public.risa_sql_projects(owner_id,engine,slot) on delete cascade
);
create index risa_sql_revisions_lookup on public.risa_sql_project_revisions(owner_id,engine,slot,id desc);
alter table public.risa_sql_project_revisions enable row level security;
revoke all on public.risa_sql_project_revisions from public, anon, authenticated;
grant select on public.risa_sql_project_revisions to authenticated;
create policy "Project revisions belong to current administrator"
on public.risa_sql_project_revisions for select to authenticated
using (owner_id=(select auth.uid()) and exists (
  select 1 from public.risa_user_roles where user_id=(select auth.uid()) and role='admin'
));

create function risa_internal.archive_sql_project_revision()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.name is not distinct from old.name and new.dump is not distinct from old.dump then
    return new;
  end if;
  insert into public.risa_sql_project_revisions(owner_id,engine,slot,name,dump,saved_at)
  values(old.owner_id,old.engine,old.slot,old.name,old.dump,old.updated_at);
  delete from public.risa_sql_project_revisions r
  where r.owner_id=old.owner_id and r.engine=old.engine and r.slot=old.slot
    and r.id not in (
      select v.id from public.risa_sql_project_revisions v
      where v.owner_id=old.owner_id and v.engine=old.engine and v.slot=old.slot
      order by v.id desc limit 5
    );
  return new;
end;
$$;
revoke all on function risa_internal.archive_sql_project_revision() from public, anon, authenticated;
create trigger risa_sql_archive_revision
before update on public.risa_sql_projects
for each row execute function risa_internal.archive_sql_project_revision();
notify pgrst, 'reload schema';
