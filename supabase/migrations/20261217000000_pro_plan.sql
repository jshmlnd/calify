-- Calify Pro: who is subscribed, and how many people a Listen together room holds.
-- Only the billing webhook (service role) writes subscriptions; a signed-in user can read just their own row.

create table public.subscriptions (
  user_id uuid primary key references public.profiles on delete cascade,
  pro_until timestamptz,
  portal_url text check (char_length(portal_url) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
create policy "subscriptions: read own" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

-- Pro = pro_until in the future, so a cancel webhook that never arrives still expires on time.
create function public.is_pro(uid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select pro_until > now() from public.subscriptions where user_id = uid), false)
$$;
revoke execute on function public.is_pro(uuid) from public, anon, authenticated;

-- Room size (host included): 5 for a Pro host, 2 otherwise. Existing active rooms take the default of 2.
alter table public.sessions add column max_members int not null default 2 check (max_members in (2, 5));

-- Always set from the host's plan; whatever the client sends is ignored (clients can't update this column either: see sessions_update_grant).
create function public.sessions_set_cap() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.max_members := case when public.is_pro(new.host) then 5 else 2 end;
  return new;
end $$;
revoke execute on function public.sessions_set_cap() from public, anon, authenticated;
create trigger sessions_set_cap before insert on public.sessions for each row execute function public.sessions_set_cap();

-- The host is one of max_members, so a room holds max_members - 1 listeners. The row lock on the session serializes concurrent inserts.
create or replace function public.session_members_cap() returns trigger language plpgsql security definer set search_path = '' as $$
declare cap int;
begin
  select max_members into cap from public.sessions where id = new.session_id for update;
  if (select count(*) from public.session_members where session_id = new.session_id) >= coalesce(cap, 2) - 1 then
    raise exception 'Session is full' using errcode = 'P0001', hint = 'full';
  end if;
  return new;
end $$;
