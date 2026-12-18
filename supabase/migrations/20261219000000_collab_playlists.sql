-- Calify Pro collaborative playlists: a shared list of song metadata (title, artist, album, duration; never audio)
-- that friends join with an invite code. Each member's app matches rows to their own local files.
--
-- Who can do what:
-- * Read (collab_playlists, collab_members, collab_tracks): members only, Pro or not (a lapsed member keeps read access).
--   A non-member reads nothing. Nobody reads invite_code through the table (no column grant): the owner gets it from collab_invite_code().
--   So `select *` on collab_playlists fails on purpose; the app lists columns.
-- * Add or remove songs: direct table writes on collab_tracks, checked by RLS at write time. Adding needs a Pro member
--   with added_by = themselves; removing needs the song's adder or the owner, who must also be Pro. No updates.
-- * Everything else (create, join, leave, remove a member, rename, delete, invite code, reset code) goes through the
--   security definer functions below, which use auth.uid() for the caller. Creating and joining need Pro.
-- * Limits: 10 members per playlist (owner included) and 500 songs, each enforced under a lock on the playlist row.
-- Errors use errcode P0001 with a hint: pro, full, code, limit or owner. A duplicate song is a plain 23505 (unique violation).

-- ---------- tables
create table public.collab_playlists (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  invite_code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.collab_members (
  playlist_id uuid not null references public.collab_playlists on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (playlist_id, user_id)
);
create index collab_members_user_idx on public.collab_members (user_id);

-- added_by is nullable: deleting a user's account keeps the songs they added.
create table public.collab_tracks (
  id bigint generated always as identity primary key,
  playlist_id uuid not null references public.collab_playlists on delete cascade,
  track_key text not null check (char_length(track_key) <= 500),
  title text not null check (char_length(title) <= 200),
  artist text not null default '' check (char_length(artist) <= 200),
  album text not null default '' check (char_length(album) <= 200),
  duration int not null default 0 check (duration between 0 and 86400),
  added_by uuid default auth.uid() references public.profiles on delete set null,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_key)
);

alter table public.collab_playlists enable row level security;
alter table public.collab_members enable row level security;
alter table public.collab_tracks enable row level security;

-- Grants: select only, and on collab_playlists only the columns that are not the invite code.
revoke all on public.collab_playlists, public.collab_members, public.collab_tracks from anon, authenticated;
grant select (id, owner, name, created_at, updated_at) on public.collab_playlists to authenticated;
grant select on public.collab_members to authenticated;
grant select, insert, delete on public.collab_tracks to authenticated;

-- ---------- helpers used by policies (security definer so policies never recurse into each other's RLS)
-- Answers only for the caller: asking about another user always gives false, so it can't be used to probe who is in a playlist.
create function public.is_collab_member(p_id uuid, p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_uid is not null and p_uid = (select auth.uid())
    and exists (select 1 from public.collab_members where playlist_id = p_id and user_id = p_uid)
$$;

-- is_pro() is not executable by clients, so policies reach it through these.
create function public.collab_can_add(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_collab_member(p_id, (select auth.uid())) and public.is_pro((select auth.uid()))
$$;

-- The song's adder or the playlist owner, if still a member and Pro.
create function public.collab_can_remove(p_id uuid, p_added_by uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.collab_can_add(p_id) and (
    coalesce(p_added_by = (select auth.uid()), false)
    or exists (select 1 from public.collab_playlists where id = p_id and owner = (select auth.uid())))
$$;

revoke execute on function public.is_collab_member(uuid, uuid), public.collab_can_add(uuid), public.collab_can_remove(uuid, uuid) from public, anon;
grant execute on function public.is_collab_member(uuid, uuid), public.collab_can_add(uuid), public.collab_can_remove(uuid, uuid) to authenticated;

-- ---------- policies
create policy "collab_playlists: members read" on public.collab_playlists for select to authenticated
  using (public.is_collab_member(id, (select auth.uid())));
create policy "collab_members: members read" on public.collab_members for select to authenticated
  using (public.is_collab_member(playlist_id, (select auth.uid())));
create policy "collab_tracks: members read" on public.collab_tracks for select to authenticated
  using (public.is_collab_member(playlist_id, (select auth.uid())));
create policy "collab_tracks: Pro members add own" on public.collab_tracks for insert to authenticated
  with check (added_by = (select auth.uid()) and public.collab_can_add(playlist_id));
create policy "collab_tracks: adder or owner removes" on public.collab_tracks for delete to authenticated
  using (public.collab_can_remove(playlist_id, added_by));

-- ---------- triggers on collab_tracks
-- 500 songs per playlist. The row lock on the playlist serializes concurrent inserts.
create function public.collab_tracks_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_collab_member(new.playlist_id, (select auth.uid())) then
    raise exception 'You''re no longer in this playlist.' using errcode = 'P0001', hint = 'gone';
  end if;
  -- Runs before RLS: refuse non-members and non-Pro first, so they get hint pro and never take the lock or see the cap.
  if not public.collab_can_add(new.playlist_id) then
    raise exception 'Collaborative playlists are part of Calify Pro.' using errcode = 'P0001', hint = 'pro';
  end if;
  perform 1 from public.collab_playlists where id = new.playlist_id for update;
  if (select count(*) from public.collab_tracks where playlist_id = new.playlist_id) >= 500 then
    raise exception 'Playlist is full' using errcode = 'P0001', hint = 'limit';
  end if;
  return new;
end $$;
create trigger collab_tracks_cap before insert on public.collab_tracks for each row execute function public.collab_tracks_cap();

-- Adding or removing a song counts as activity, so the app can order playlists by recent change.
create function public.collab_tracks_touch() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.collab_playlists set updated_at = now() where id = coalesce(new.playlist_id, old.playlist_id);
  return null;
end $$;
create trigger collab_tracks_touch after insert or delete on public.collab_tracks for each row execute function public.collab_tracks_touch();

revoke execute on function public.collab_tracks_cap(), public.collab_tracks_touch() from public, anon, authenticated;

-- ---------- invite codes: first 10 hex characters of a random uuid, upper-cased (like 3F9A0C12BE)
-- The unique constraint is the real guard; this just avoids a clash up front, bounded to a few tries.
create function public.collab_gen_code() returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  for i in 1..10 loop
    c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    if not exists (select 1 from public.collab_playlists where invite_code = c) then
      return c;
    end if;
  end loop;
  raise exception 'Could not make an invite code' using errcode = 'P0001', hint = 'code';
end $$;
revoke execute on function public.collab_gen_code() from public, anon, authenticated;

-- ---------- functions (the caller is always auth.uid())
create function public.create_collab(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pid uuid;
begin
  if not public.is_pro(uid) then
    raise exception 'Calify Pro is needed for shared playlists' using errcode = 'P0001', hint = 'pro';
  end if;
  insert into public.collab_playlists (owner, name, invite_code) values (uid, p_name, public.collab_gen_code()) returning id into pid;
  insert into public.collab_members (playlist_id, user_id) values (pid, uid);
  return pid;
end $$;

create function public.join_collab(p_code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pid uuid;
begin
  if not public.is_pro(uid) then
    raise exception 'Calify Pro is needed for shared playlists' using errcode = 'P0001', hint = 'pro';
  end if;
  select id into pid from public.collab_playlists where invite_code = upper(p_code);
  if pid is null then
    raise exception 'That code does not match a playlist' using errcode = 'P0001', hint = 'code';
  end if;
  if exists (select 1 from public.collab_members where playlist_id = pid and user_id = uid) then
    return pid;
  end if;
  -- Serialize joins on the playlist row, then look again: it may have been deleted or the code reset while we waited.
  perform 1 from public.collab_playlists where id = pid and invite_code = upper(p_code) for update;
  if not found then
    raise exception 'That code does not match a playlist' using errcode = 'P0001', hint = 'code';
  end if;
  if exists (select 1 from public.collab_members where playlist_id = pid and user_id = uid) then
    return pid;
  end if;
  if (select count(*) from public.collab_members where playlist_id = pid) >= 10 then
    raise exception 'Playlist is full' using errcode = 'P0001', hint = 'full';
  end if;
  insert into public.collab_members (playlist_id, user_id) values (pid, uid);
  return pid;
end $$;

create function public.collab_invite_code(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  select invite_code into c from public.collab_playlists where id = p_id and owner = auth.uid();
  if c is null then
    raise exception 'Only the owner can do that' using errcode = 'P0001', hint = 'owner';
  end if;
  return c;
end $$;

create function public.reset_collab_code(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not exists (select 1 from public.collab_playlists where id = p_id and owner = auth.uid()) then
    raise exception 'Only the owner can do that' using errcode = 'P0001', hint = 'owner';
  end if;
  update public.collab_playlists set invite_code = public.collab_gen_code(), updated_at = now() where id = p_id returning invite_code into c;
  return c;
end $$;

create function public.rename_collab(p_id uuid, p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.collab_playlists where id = p_id and owner = auth.uid()) then
    raise exception 'Only the owner can do that' using errcode = 'P0001', hint = 'owner';
  end if;
  if p_name is null or char_length(p_name) not between 1 and 80 then
    raise exception 'Names are 1 to 80 characters' using errcode = 'P0001', hint = 'name';
  end if;
  update public.collab_playlists set name = p_name, updated_at = now() where id = p_id;
end $$;

create function public.delete_collab(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.collab_playlists where id = p_id and owner = auth.uid()) then
    raise exception 'Only the owner can do that' using errcode = 'P0001', hint = 'owner';
  end if;
  delete from public.collab_playlists where id = p_id;
end $$;

-- Owner removes someone else. Removing the owner (so, yourself) is refused: delete the playlist instead.
create function public.remove_collab_member(p_id uuid, p_uid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.collab_playlists where id = p_id and owner = auth.uid()) or p_uid is not distinct from auth.uid() then
    raise exception 'Only the owner can do that' using errcode = 'P0001', hint = 'owner';
  end if;
  delete from public.collab_members where playlist_id = p_id and user_id = p_uid;
end $$;

-- A member leaves; the owner can't (hint owner). Anyone else, or an unknown playlist, is a no-op.
create function public.leave_collab(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.collab_playlists where id = p_id and owner = auth.uid()) then
    raise exception 'The owner can not leave: delete the playlist instead' using errcode = 'P0001', hint = 'owner';
  end if;
  delete from public.collab_members where playlist_id = p_id and user_id = auth.uid();
end $$;

-- Functions: signed-in users only (Supabase grants new functions to anon by default).
revoke execute on function
  public.create_collab(text), public.join_collab(text), public.collab_invite_code(uuid), public.reset_collab_code(uuid),
  public.rename_collab(uuid, text), public.delete_collab(uuid), public.remove_collab_member(uuid, uuid), public.leave_collab(uuid)
  from public, anon;
grant execute on function
  public.create_collab(text), public.join_collab(text), public.collab_invite_code(uuid), public.reset_collab_code(uuid),
  public.rename_collab(uuid, text), public.delete_collab(uuid), public.remove_collab_member(uuid, uuid), public.leave_collab(uuid)
  to authenticated;
