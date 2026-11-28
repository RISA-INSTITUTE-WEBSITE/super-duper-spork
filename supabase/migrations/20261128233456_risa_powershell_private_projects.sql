create table if not exists public.risa_powershell_projects (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  scripts jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint powershell_project_size check (
    case when jsonb_typeof(scripts) = 'array'
      then jsonb_array_length(scripts) <= 30 and octet_length(scripts::text) <= 2000000
      else false end
  )
);
alter table public.risa_powershell_projects enable row level security;
revoke all on public.risa_powershell_projects from public, anon, authenticated;
grant select, insert, update on public.risa_powershell_projects to authenticated;
create policy "Administrators access only their own PowerShell project"
on public.risa_powershell_projects for all to authenticated
using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.risa_user_roles r
    where r.user_id = (select auth.uid()) and r.role = 'admin'
  )
)
with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.risa_user_roles r
    where r.user_id = (select auth.uid()) and r.role = 'admin'
  )
);
notify pgrst, 'reload schema';
