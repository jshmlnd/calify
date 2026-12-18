-- Calify Pro cloud library sync: one row per song a user has put in their Cloudflare R2 library (never the audio itself).
--
-- Who can do what:
-- * library_files: a signed-in user reads only their own rows. Nobody writes through the API: the Edge Function
--   `library-sync` (service role) inserts, updates and deletes rows.
-- * library_terms: a signed-in user reads only their own row and records acceptance with accept_library_terms() (idempotent).
-- * blocked_hashes: no client access at all (service role only). takedown_hash() adds a lowercase 64-hex hash and marks every
--   matching library_files row 'removed' (a 'deleted' tombstone stays as it is: it has no object).
-- * status: 'pending' (link issued), 'ready' (object stored), 'removed' (takedown: cleanup deletes the object and row) and
--   'deleted' (the user removed it from the cloud: a tombstone without object, so sync does not upload the song again;
--   it does not count toward the quota).
-- * library_cleanup_list(): service role only. Lists rows to delete from R2: removed, pending for over 60 minutes (stale),
--   and every row of a user whose Pro ended over 30 days ago (lapsed, tombstones included). A user with no subscriptions row is never lapsed.
-- * One row per (user_id, sha256): the same file twice is one row. No cross-user dedupe.

-- ---------- tables
create table public.library_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint not null check (size between 1 and 157286400),
  name text not null check (char_length(name) between 1 and 200),
  title text not null check (char_length(title) <= 200),
  artist text not null default '' check (char_length(artist) <= 200),
  album text not null default '' check (char_length(album) <= 200),
  duration int not null default 0 check (duration between 0 and 86400),
  r2_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'ready', 'removed', 'deleted')),
  created_at timestamptz not null default now(),
  unique (user_id, sha256)
);

create table public.library_terms (
  user_id uuid primary key references public.profiles on delete cascade,
  accepted_at timestamptz not null default now()
);

create table public.blocked_hashes (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  reason text not null default '',
  created_at timestamptz not null default now()
);

alter table public.library_files enable row level security;
alter table public.library_terms enable row level security;
alter table public.blocked_hashes enable row level security;

-- Grants: select only, own rows only. blocked_hashes has no client grant and no policy.
revoke all on public.library_files, public.library_terms, public.blocked_hashes from anon, authenticated;
grant select on public.library_files, public.library_terms to authenticated;
-- The Edge Functions use the service role: say so rather than lean on Supabase's default privileges.
grant select, insert, update, delete on public.library_files to service_role;
grant select on public.library_terms, public.blocked_hashes to service_role;

create policy "library_files: read own" on public.library_files for select to authenticated
  using (user_id = (select auth.uid()));
create policy "library_terms: read own" on public.library_terms for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------- functions
create function public.accept_library_terms() returns void language sql security definer set search_path = '' as $$
  insert into public.library_terms (user_id) values ((select auth.uid())) on conflict do nothing
$$;

-- Blocks a hash and marks matching rows removed (cleanup deletes the objects). Returns the rows changed.
create function public.takedown_hash(p_sha text) returns int language plpgsql security definer set search_path = '' as $$
declare n int; h text := lower(p_sha);
begin
  insert into public.blocked_hashes (sha256) values (h) on conflict do nothing;
  update public.library_files set status = 'removed' where sha256 = h and status not in ('removed', 'deleted');
  get diagnostics n = row_count;
  return n;
end $$;

-- Rows cleanup should delete ('deleted' tombstones only when lapsed: they have no object, a missing object counts as done). The first 20 users (by id) that have any such row, then up to p_limit of their rows.
create function public.library_cleanup_list(p_limit int) returns table (id uuid, user_id uuid, r2_key text, why text)
language sql stable security definer set search_path = '' as $$
  with c as (
    select f.id, f.user_id, f.r2_key,
      case
        when f.status = 'removed' then 'removed'
        when f.status = 'pending' and f.created_at < now() - interval '60 minutes' then 'stale'
        when s.pro_until + interval '30 days' < now() then 'lapsed'
      end as why
    from public.library_files f
    left join public.subscriptions s on s.user_id = f.user_id
  ), e as (
    select * from c where c.why is not null
  ), u as (
    select distinct e.user_id from e order by e.user_id limit 20
  )
  select e.id, e.user_id, e.r2_key, e.why
  from e join u on u.user_id = e.user_id
  order by e.user_id, e.id
  limit greatest(p_limit, 0)
$$;

-- Functions: nobody by default (Supabase grants new functions to anon); accept_library_terms for signed-in users,
-- the other two for the service role only.
revoke execute on function public.accept_library_terms(), public.takedown_hash(text), public.library_cleanup_list(int)
  from public, anon, authenticated;
grant execute on function public.accept_library_terms() to authenticated;
grant execute on function public.takedown_hash(text), public.library_cleanup_list(int) to service_role;
