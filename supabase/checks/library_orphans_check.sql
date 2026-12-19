-- Rolled-back write check for 20261221000000_library_orphans.sql. Ends with an exception on purpose.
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
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); u uuid; keys text;
begin
  foreach u in array array[a, b] loop
    insert into auth.users (id, instance_id, aud, role, email)
      values (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@check.invalid');
    insert into public.profiles (id, name) values (u, 'T' || substr(u::text, 1, 6)) on conflict (id) do nothing;
  end loop;
  perform pg_temp.lf(a, 'orph-ready', 'ready');
  perform pg_temp.lf(a, 'orph-pending', 'pending');
  perform pg_temp.lf(a, 'orph-deleted', 'deleted');
  perform pg_temp.lf(a, 'orph-removed', 'removed');
  perform pg_temp.lf(b, 'orph-b', 'ready');

  delete from public.profiles where id = a;

  perform pg_temp.eq('rows cascaded', (select count(*) from public.library_files where user_id = a)::text, '0');
  perform pg_temp.eq('three orphans of a', (select count(*) from public.library_orphans where r2_key like a || '/%')::text, '3');
  keys := (select string_agg(r2_key, ',' order by r2_key) from public.library_orphans where r2_key like a || '/%');
  perform pg_temp.eq('ready key kept', (keys like '%' || md5('orph-ready') || '%')::text, 'true');
  perform pg_temp.eq('pending key kept', (keys like '%' || md5('orph-pending') || '%')::text, 'true');
  perform pg_temp.eq('deleted key not kept', (keys like '%' || md5('orph-deleted') || '%')::text, 'false');
  perform pg_temp.eq('removed key kept', (keys like '%' || md5('orph-removed') || '%')::text, 'true');
  perform pg_temp.eq('other user untouched', (select count(*) from public.library_orphans where r2_key like b || '/%')::text, '0');

  -- b has one ready file: deleting b records it too
  delete from public.profiles where id = b;
  perform pg_temp.eq('b recorded', (select count(*) from public.library_orphans where r2_key like b || '/%')::text, '1');

  -- privileges
  perform pg_temp.eq('client no select', has_table_privilege('authenticated', 'public.library_orphans', 'select')::text, 'false');
  perform pg_temp.eq('client no delete', has_table_privilege('authenticated', 'public.library_orphans', 'delete')::text, 'false');
  perform pg_temp.eq('anon no select', has_table_privilege('anon', 'public.library_orphans', 'select')::text, 'false');
  perform pg_temp.eq('service selects', has_table_privilege('service_role', 'public.library_orphans', 'select')::text, 'true');
  perform pg_temp.eq('service deletes', has_table_privilege('service_role', 'public.library_orphans', 'delete')::text, 'true');
  perform pg_temp.eq('client cannot run trigger fn', has_function_privilege('authenticated', 'public.library_orphan_keys()', 'execute')::text, 'false');
  perform pg_temp.fails(a, 'select * from public.library_orphans', '42501', 'client read refused');

  raise exception 'CHECKS PASSED (rolled back)';
end $$;
