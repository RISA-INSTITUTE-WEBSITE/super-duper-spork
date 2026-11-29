create table public.risa_powershell_git_backups (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  bundle text not null check (char_length(bundle) between 1 and 20000),
  updated_at timestamptz not null default now()
);
alter table public.risa_powershell_git_backups enable row level security;
revoke all on public.risa_powershell_git_backups from public, anon, authenticated;
grant select, insert, update on public.risa_powershell_git_backups to authenticated;
create policy "Administrators access only their own Git backup"
on public.risa_powershell_git_backups for all to authenticated
using (owner_id=(select auth.uid()) and exists (
  select 1 from public.risa_user_roles r where r.user_id=(select auth.uid()) and r.role='admin'
))
with check (owner_id=(select auth.uid()) and exists (
  select 1 from public.risa_user_roles r where r.user_id=(select auth.uid()) and r.role='admin'
));
notify pgrst, 'reload schema';
