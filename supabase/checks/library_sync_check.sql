-- Rolled-back write check for 20261220000000_library_sync.sql. Ends with an exception on purpose.
create function pg_temp.claims(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
end $$;

-- run a query returning one value as user u
create function pg_temp.val(u uuid, q text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.claims(u);
  set local role authenticated;
  begin
    execute q into r;
  exception when others then
    reset role; raise;
  end;
  reset role;
  return r;
end $$;

-- run a statement as user u, expecting success
create function pg_temp.ok(u uuid, q text) returns void language plpgsql as $$
begin
  perform pg_temp.claims(u);
  set local role authenticated;
  begin
    execute q;
  exception when others then
    reset role; raise;
  end;
  reset role;
end $$;

-- run a statement as user u, expecting failure with the given hint or sqlstate
create function pg_temp.fails(u uuid, q text, want text, label text) returns void language plpgsql as $$
declare got text; st text; h text;
begin
  perform pg_temp.claims(u);
  set local role authenticated;
  begin
    execute q;
    reset role;
    raise exception 'FAIL [%]: was accepted', label using errcode = 'XX999';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    st := sqlstate;
    reset role;
    if st = 'XX999' then raise; end if;
    got := coalesce(nullif(h, ''), st);
    if want is distinct from h and want is distinct from st then
      raise exception 'FAIL [%]: wanted %, got % (%)', label, want, got, sqlerrm using errcode = 'XX999';
    end if;
  end;
end $$;

create function pg_temp.eq(label text, got text, want text) returns void language plpgsql as $$
begin
  if got is distinct from want then
    raise exception 'FAIL [%]: wanted %, got %', label, want, got using errcode = 'XX999';
  end if;
end $$;

-- insert a library row as the table owner (clients have no write grant); returns its id
create function pg_temp.lf(u uuid, tag text, st text) returns uuid language sql as $$
  insert into public.library_files (user_id, sha256, size, name, title, r2_key, status)
  values (u, md5(tag) || md5(tag || 'x'), 1000, tag || '.mp3', tag, u || '/' || md5(tag) || md5(tag || 'x'), st)
  returning id
$$;

do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); pro uuid := gen_random_uuid();
  l31 uuid := gen_random_uuid(); l29 uuid := gen_random_uuid(); nosub uuid := gen_random_uuid();
  m uuid[] := array(select gen_random_uuid() from generate_series(1, 22));
  u uuid; fa uuid; fb uuid; shared text := md5('shared') || md5('sharedx'); up text := md5('up') || md5('upx'); p text; listed jsonb; n int;
begin
  -- users: a, b Pro; pro Pro; l31 Pro ended 31 days ago; l29 ended 29 days ago; nosub never had a subscription; m1..m22 lapsed
  foreach u in array array[a, b, pro, l31, l29, nosub] || m loop
    insert into auth.users (id, instance_id, aud, role, email)
      values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@check.invalid');
    insert into public.profiles (id, name) values (u, 'T' || substr(u::text, 1, 6)) on conflict (id) do nothing;
  end loop;
  foreach u in array array[a, b, pro] loop
    insert into public.subscriptions (user_id, pro_until) values (u, now() + interval '30 days');
  end loop;
  insert into public.subscriptions (user_id, pro_until) values (l31, now() - interval '31 days'), (l29, now() - interval '29 days');

  -- own rows only
  fa := pg_temp.lf(a, 'song-a', 'ready');
  fb := pg_temp.lf(b, 'song-b', 'ready');
  perform pg_temp.eq('a reads own file', pg_temp.val(a, 'select count(*)::text from public.library_files'), '1');
  perform pg_temp.eq('a reads only a', pg_temp.val(a, 'select user_id::text from public.library_files'), a::text);
  perform pg_temp.eq('b reads own file', pg_temp.val(b, 'select count(*)::text from public.library_files'), '1');
  perform pg_temp.eq('b cannot see a file', pg_temp.val(b, format($q$select count(*)::text from public.library_files where id=%L$q$, fa)), '0');

  -- clients cannot write library_files
  perform pg_temp.fails(a, format($q$insert into public.library_files (user_id, sha256, size, name, title, r2_key) values (%L, %L, 10, 'n', 't', 'k-client')$q$, a, md5('c') || md5('cx')), '42501', 'client insert');
  perform pg_temp.fails(a, format($q$update public.library_files set title='x' where id=%L$q$, fa), '42501', 'client update');
  perform pg_temp.fails(a, format($q$delete from public.library_files where id=%L$q$, fa), '42501', 'client delete');
  perform pg_temp.fails(a, format($q$update public.library_files set status='deleted' where id=%L$q$, fa), '42501', 'client tombstone');
  perform pg_temp.eq('row untouched', (select title from public.library_files where id = fa), 'song-a');

  -- status: the tombstone value 'deleted' is accepted, an unknown one is not
  begin
    update public.library_files set status = 'bogus' where id = fa;
    raise exception 'FAIL [bad status]: was accepted' using errcode = 'XX999';
  exception when check_violation then null;
  end;
  perform pg_temp.lf(a, 'tomb-status', 'deleted');
  delete from public.library_files where title = 'tomb-status';

  -- service role (the Edge Functions) keeps the grants it needs
  foreach p in array array['select', 'insert', 'update', 'delete'] loop
    perform pg_temp.eq('service library_files ' || p, has_table_privilege('service_role', 'public.library_files', p)::text, 'true');
  end loop;
  perform pg_temp.eq('service reads blocked_hashes', has_table_privilege('service_role', 'public.blocked_hashes', 'select')::text, 'true');
  perform pg_temp.eq('service reads library_terms', has_table_privilege('service_role', 'public.library_terms', 'select')::text, 'true');

  -- one row per (user, hash); a different user may hold the same hash
  begin
    insert into public.library_files (user_id, sha256, size, name, title, r2_key)
      select user_id, sha256, size, name, title, 'k-dup' from public.library_files where id = fa;
    raise exception 'FAIL [duplicate user+hash]: was accepted' using errcode = 'XX999';
  exception when unique_violation then null;
  end;
  insert into public.library_files (user_id, sha256, size, name, title, r2_key)
    select b, sha256, size, name, title, 'k-other-user' from public.library_files where id = fa;
  delete from public.library_files where r2_key = 'k-other-user';

  -- terms: own row only, accept twice leaves one row
  perform pg_temp.ok(a, 'select public.accept_library_terms()');
  perform pg_temp.ok(a, 'select public.accept_library_terms()');
  perform pg_temp.eq('terms once', (select count(*) from public.library_terms where user_id = a)::text, '1');
  perform pg_temp.eq('a reads own terms', pg_temp.val(a, 'select count(*)::text from public.library_terms'), '1');
  perform pg_temp.eq('b sees no terms', pg_temp.val(b, 'select count(*)::text from public.library_terms'), '0');
  perform pg_temp.fails(a, format($q$insert into public.library_terms (user_id) values (%L)$q$, b), '42501', 'client terms insert');
  perform pg_temp.fails(a, 'select * from public.blocked_hashes', '42501', 'client reads blocked_hashes');

  -- clients cannot call the service-only functions
  perform pg_temp.fails(a, format($q$select public.takedown_hash(%L)$q$, shared), '42501', 'client takedown');
  perform pg_temp.fails(a, 'select * from public.library_cleanup_list(10)', '42501', 'client cleanup list');
  perform pg_temp.eq('service takes down', has_function_privilege('service_role', 'public.takedown_hash(text)', 'execute')::text, 'true');
  perform pg_temp.eq('service lists', has_function_privilege('service_role', 'public.library_cleanup_list(int)', 'execute')::text, 'true');
  perform pg_temp.eq('anon takedown', has_function_privilege('anon', 'public.takedown_hash(text)', 'execute')::text, 'false');
  perform pg_temp.eq('anon lists', has_function_privilege('anon', 'public.library_cleanup_list(int)', 'execute')::text, 'false');

  -- takedown: marks only that hash's rows (here two users hold it), returns the count
  delete from public.library_files;
  insert into public.library_files (user_id, sha256, size, name, title, r2_key)
    values (a, shared, 1000, 'a.mp3', 'a', 'k-ta'), (b, shared, 1000, 'b.mp3', 'b', 'k-tb');
  perform pg_temp.lf(a, 'other', 'ready');
  perform pg_temp.eq('takedown count', public.takedown_hash(shared)::text, '2');
  perform pg_temp.eq('shared rows removed', (select count(*) from public.library_files where sha256 = shared and status = 'removed')::text, '2');
  perform pg_temp.eq('other row untouched', (select count(*) from public.library_files where sha256 <> shared and status = 'ready')::text, '1');
  perform pg_temp.eq('hash blocked', (select count(*) from public.blocked_hashes where sha256 = shared)::text, '1');
  perform pg_temp.eq('takedown again', public.takedown_hash(shared)::text, '0');
  perform pg_temp.eq('still one blocked row', (select count(*) from public.blocked_hashes where sha256 = shared)::text, '1');
  -- a tombstone (no object) is left alone by a takedown
  insert into public.library_files (user_id, sha256, size, name, title, r2_key, status) values (pro, shared, 1000, 'p.mp3', 'p', 'k-tp', 'deleted');
  perform pg_temp.eq('takedown skips tombstone', public.takedown_hash(shared)::text, '0');
  perform pg_temp.eq('tombstone kept', (select status from public.library_files where r2_key = 'k-tp'), 'deleted');
  -- hashes are lowercase 64-hex: junk is rejected, upper case blocks the lowercase hash
  begin
    perform public.takedown_hash('xyz');
    raise exception 'FAIL [bad hash]: was accepted' using errcode = 'XX999';
  exception when check_violation then null;
  end;
  begin
    insert into public.blocked_hashes (sha256) values (upper(up));
    raise exception 'FAIL [upper hash row]: was accepted' using errcode = 'XX999';
  exception when check_violation then null;
  end;
  perform public.takedown_hash(upper(up));
  perform pg_temp.eq('upper blocks lowercase', (select count(*) from public.blocked_hashes where sha256 = up)::text, '1');

  -- cleanup list
  delete from public.library_files;
  perform pg_temp.lf(a, 'removed', 'removed');                      -- removed
  perform pg_temp.lf(a, 'fresh', 'pending');                        -- pending, new: not listed
  perform pg_temp.lf(a, 'stale', 'pending');                        -- pending 2 hours: stale
  update public.library_files set created_at = now() - interval '2 hours' where title = 'stale';
  perform pg_temp.lf(b, 'almost', 'pending');                       -- pending 59 minutes: not listed
  update public.library_files set created_at = now() - interval '59 minutes' where title = 'almost';
  perform pg_temp.lf(pro, 'pro-ready', 'ready');                    -- Pro user: not listed
  perform pg_temp.lf(l31, 'lapsed31', 'ready');                     -- 31 days after Pro ended: lapsed
  perform pg_temp.lf(l29, 'lapsed29', 'ready');                     -- 29 days: still downloadable, not listed
  perform pg_temp.lf(nosub, 'nosub', 'ready');                      -- no subscriptions row: never lapsed
  perform pg_temp.lf(a, 'tomb-a', 'deleted');                       -- tombstone of a Pro user: not listed
  perform pg_temp.lf(l31, 'tomb-l31', 'deleted');                   -- tombstone of a lapsed user: listed as lapsed
  select jsonb_object_agg(f.title, l.why) into listed from public.library_cleanup_list(100) l join public.library_files f on f.id = l.id;
  perform pg_temp.eq('listed count', (select count(*) from jsonb_object_keys(listed))::text, '4');
  perform pg_temp.eq('removed listed', listed ->> 'removed', 'removed');
  perform pg_temp.eq('stale listed', listed ->> 'stale', 'stale');
  perform pg_temp.eq('lapsed listed', listed ->> 'lapsed31', 'lapsed');
  perform pg_temp.eq('lapsed tombstone listed', listed ->> 'tomb-l31', 'lapsed');
  perform pg_temp.eq('live tombstone not listed', ((listed ->> 'tomb-a') is null)::text, 'true');
  perform pg_temp.eq('list limit', (select count(*) from public.library_cleanup_list(2))::text, '2');
  perform pg_temp.eq('list limit 0', (select count(*) from public.library_cleanup_list(0))::text, '0');

  -- never more than 20 users: m1..m22 lapsed with 3 rows each; the table already has a (removed, stale) and l31
  foreach u in array m loop
    insert into public.subscriptions (user_id, pro_until) values (u, now() - interval '40 days');
    perform pg_temp.lf(u, 'm1-' || u, 'ready');
    perform pg_temp.lf(u, 'm2-' || u, 'ready');
    perform pg_temp.lf(u, 'm3-' || u, 'ready');
  end loop;
  select count(distinct user_id) into n from public.library_cleanup_list(1000);
  perform pg_temp.eq('at most 20 users', n::text, '20');
  perform pg_temp.eq('all rows of those users', (select count(*) from public.library_cleanup_list(1000))::text,
    (select count(*) from public.library_files where user_id in (select user_id from public.library_cleanup_list(1000))
      and title not in ('fresh', 'almost', 'pro-ready', 'lapsed29', 'nosub', 'tomb-a'))::text);
  -- the same 20 users every time: the lowest ids among a, l31 and m1..m22
  perform pg_temp.eq('first users by id', (select string_agg(user_id::text, ',' order by user_id) from (select distinct user_id from public.library_cleanup_list(1000)) q),
    (select string_agg(x::text, ',' order by x) from (select x from unnest(array[a, l31] || m) x order by x limit 20) q));

  raise exception 'CHECKS PASSED (rolled back)';
end $$;
