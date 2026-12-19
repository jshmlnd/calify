-- Cloud library: remember the R2 objects of a deleted account.
-- Deleting a user cascades to library_files and the rows vanish, but the audio objects stay in R2. A BEFORE DELETE
-- trigger on profiles (which fires before the cascade) copies the keys of that user's 'ready', 'pending' and 'removed' rows (a takedown
-- only flips the status; the object stays until cleanup runs, so these three still have one) into library_orphans; the library-cleanup function deletes those objects and then the rows.
-- Every other delete path (cleanup, remove, takedown) already deletes the object first, so nothing else is recorded.
-- library_orphans: service role only, no client access.

create table public.library_orphans (
  r2_key text primary key,
  created_at timestamptz not null default now()
);
alter table public.library_orphans enable row level security;
revoke all on public.library_orphans from anon, authenticated;
grant select, delete on public.library_orphans to service_role;

create function public.library_orphan_keys() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.library_orphans (r2_key)
    select r2_key from public.library_files where user_id = old.id and status in ('ready', 'pending', 'removed')
    on conflict do nothing;
  return old;
end $$;
revoke execute on function public.library_orphan_keys() from public, anon, authenticated;

create trigger library_orphan_keys before delete on public.profiles
  for each row execute function public.library_orphan_keys();
