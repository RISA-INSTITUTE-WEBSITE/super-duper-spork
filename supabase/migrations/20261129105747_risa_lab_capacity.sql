-- One reservation per administrator, shared across browser tabs and server instances.
create table risa_internal.lab_slots (
  owner_id uuid primary key,
  lease_id uuid not null,
  expires_at timestamptz not null
);
alter table risa_internal.lab_slots enable row level security;
revoke all on risa_internal.lab_slots from public, anon, authenticated;

create function risa_internal.change_lab_slot(p_lease uuid, p_release boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or p_lease is null or p_release is null or not exists (
    select 1 from public.risa_user_roles where user_id = actor and role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_release then
    delete from risa_internal.lab_slots where owner_id = actor and lease_id = p_lease;
    return found;
  end if;
  insert into risa_internal.lab_slots as slots (owner_id, lease_id, expires_at)
  values (actor, p_lease, now() + interval '7 minutes')
  on conflict (owner_id) do update
    set lease_id = excluded.lease_id, expires_at = excluded.expires_at
    where slots.expires_at <= now();
  return found;
end;
$$;
revoke all on function risa_internal.change_lab_slot(uuid, boolean) from public, anon, authenticated;
grant usage on schema risa_internal to authenticated;
grant execute on function risa_internal.change_lab_slot(uuid, boolean) to authenticated;

create function public.risa_change_lab_slot(p_lease uuid, p_release boolean)
returns boolean
language sql security invoker set search_path = ''
as $$
  select risa_internal.change_lab_slot(p_lease, p_release)
$$;
revoke all on function public.risa_change_lab_slot(uuid, boolean) from public, anon, authenticated;
grant execute on function public.risa_change_lab_slot(uuid, boolean) to authenticated;
notify pgrst, 'reload schema';
