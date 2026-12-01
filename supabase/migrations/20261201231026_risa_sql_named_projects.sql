-- Bounded named project slots. Keep the legacy backup table intact during rollout.
create table public.risa_sql_projects (
  owner_id uuid not null references auth.users(id) on delete cascade,
  engine text not null check (engine in ('sqlite','postgresql','mysql')),
  slot smallint not null check (slot between 1 and 10),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  dump text not null check (octet_length(dump) between 1 and 16000),
  updated_at timestamptz not null default now(),
  primary key (owner_id, engine, slot)
);
alter table public.risa_sql_projects enable row level security;
revoke all on public.risa_sql_projects from public, anon, authenticated;
grant select, insert, update, delete on public.risa_sql_projects to authenticated;
create policy "Named SQL projects belong to current administrator"
on public.risa_sql_projects for all to authenticated
using (owner_id = (select auth.uid()) and exists (
  select 1 from public.risa_user_roles where user_id = (select auth.uid()) and role = 'admin'
))
with check (owner_id = (select auth.uid()) and exists (
  select 1 from public.risa_user_roles where user_id = (select auth.uid()) and role = 'admin'
));
insert into public.risa_sql_projects(owner_id, engine, slot, name, dump, updated_at)
select owner_id, 'sqlite', 1, 'Previous backup', dump, updated_at
from public.risa_sql_project_backups
on conflict do nothing;
notify pgrst, 'reload schema';
