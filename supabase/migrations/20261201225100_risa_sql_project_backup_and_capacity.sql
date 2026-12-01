-- Personal practice SQL backup, never executed in the institutional database.
create table public.risa_sql_project_backups (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  dump text not null check (char_length(dump) between 1 and 2000 and octet_length(dump) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.risa_sql_project_backups enable row level security;
revoke all on public.risa_sql_project_backups from public, anon, authenticated;
grant select, insert, update, delete on public.risa_sql_project_backups to authenticated;
create policy "SQL backup belongs to current administrator"
on public.risa_sql_project_backups for all to authenticated
using (owner_id = (select auth.uid()) and exists (
  select 1 from public.risa_user_roles where user_id = (select auth.uid()) and role = 'admin'
))
with check (owner_id = (select auth.uid()) and exists (
  select 1 from public.risa_user_roles where user_id = (select auth.uid()) and role = 'admin'
));

-- Share the existing atomic reservation table with Linux and PowerShell.
create function risa_internal.reserve_sql_slot(p_lease uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null or p_lease is null or not exists (
    select 1 from public.risa_user_roles where user_id = actor and role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  insert into risa_internal.lab_slots as slots (owner_id, lease_id, expires_at)
  values (actor, p_lease, now() + interval '17 minutes')
  on conflict (owner_id) do update
    set lease_id = excluded.lease_id, expires_at = excluded.expires_at
    where slots.expires_at <= now();
  return found;
end;
$$;
revoke all on function risa_internal.reserve_sql_slot(uuid) from public, anon, authenticated;
grant execute on function risa_internal.reserve_sql_slot(uuid) to authenticated;
create function public.risa_reserve_sql_slot(p_lease uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select risa_internal.reserve_sql_slot(p_lease) $$;
revoke all on function public.risa_reserve_sql_slot(uuid) from public, anon, authenticated;
grant execute on function public.risa_reserve_sql_slot(uuid) to authenticated;
notify pgrst, 'reload schema';
