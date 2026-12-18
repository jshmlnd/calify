-- Calify Pro stats: one row per real listen, logged for every signed-in user (Pro or not, so history is there on upgrade).
-- Nobody can read plays directly: my_stats() returns the top lists to Pro users only.
-- Clients must insert without asking for rows back (no select policy) and treat error code 23505 as "already saved".

create table public.plays (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  track_key text not null check (char_length(track_key) <= 500),
  title text not null check (char_length(title) <= 200),
  artist text not null default '' check (char_length(artist) <= 200),
  album text not null default '' check (char_length(album) <= 200),
  secs int not null check (secs between 1 and 86400),
  played_at timestamptz not null default now(),
  unique (user_id, track_key, played_at) -- a retried upload can't add the same play twice
);
alter table public.plays enable row level security;
revoke all on public.plays from anon, authenticated;
grant insert on public.plays to authenticated;
create policy "plays: add own" on public.plays for insert to authenticated with check (user_id = (select auth.uid()));

-- Out-of-range plays are skipped, not rewritten, so a retry never duplicates and one bad row never blocks a batch.
-- Returning null from a BEFORE INSERT trigger skips the row and the insert still succeeds.
create function public.plays_check_time() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.played_at > now() + interval '5 minutes' or new.played_at < now() - interval '60 days' then
    return null;
  end if;
  return new;
end $$;
revoke execute on function public.plays_check_time() from public, anon, authenticated;
create trigger plays_check_time before insert on public.plays for each row execute function public.plays_check_time();

-- Top 10 tracks, artists and albums plus totals. p_range: 'week' (7 days), 'month' (30), 'year' (365) or 'all'.
create function public.my_stats(p_range text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  since timestamptz;
  result jsonb;
begin
  if not public.is_pro(uid) then
    raise exception 'Calify Pro is needed for stats' using errcode = 'P0001', hint = 'pro';
  end if;
  since := case p_range
    when 'week' then now() - interval '7 days'
    when 'month' then now() - interval '30 days'
    when 'year' then now() - interval '365 days'
    when 'all' then '-infinity'::timestamptz
    else null end;
  if since is null then
    raise exception 'Unknown range' using errcode = 'P0001';
  end if;

  with p as (select * from public.plays where user_id = uid and played_at >= since)
  select jsonb_build_object(
    'plays', (select count(*)::int from p),
    'secs', (select coalesce(sum(secs), 0)::int from p),
    'tracks', coalesce((
      select jsonb_agg(t order by t.plays desc, t.secs desc)
      from (select max(title) as title, max(artist) as artist, count(*)::int as plays, sum(secs)::int as secs
            from p group by track_key order by count(*) desc, sum(secs) desc limit 10) t), '[]'::jsonb),
    'artists', coalesce((
      select jsonb_agg(t order by t.plays desc, t.secs desc)
      from (select max(artist) as artist, count(*)::int as plays, sum(secs)::int as secs
            from p group by lower(artist) order by count(*) desc, sum(secs) desc limit 10) t), '[]'::jsonb),
    'albums', coalesce((
      select jsonb_agg(t order by t.plays desc, t.secs desc)
      from (select max(album) as album, max(artist) as artist, count(*)::int as plays, sum(secs)::int as secs
            from p where album <> '' group by lower(album), lower(artist) order by count(*) desc, sum(secs) desc limit 10) t), '[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke execute on function public.my_stats(text) from public, anon;
grant execute on function public.my_stats(text) to authenticated;
