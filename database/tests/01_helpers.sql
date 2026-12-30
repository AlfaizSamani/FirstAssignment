-- Test helpers (local test database only).
create schema t;
grant usage on schema t to public;

create function t.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'TEST FAILED: %', p_msg; end if;
end $$;

-- Runs p_sql and requires it to fail with a message matching p_like.
create function t.throws(p_sql text, p_like text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike p_like then return; end if;
    raise exception 'TEST FAILED: % (wrong error: %)', p_msg, sqlerrm;
  end;
  raise exception 'TEST FAILED: % (no error raised)', p_msg;
end $$;

create function t.login(p_user uuid) returns void language sql as $$
  select set_config('role', 'authenticated', false), set_config('request.jwt.claim.sub', p_user::text, false)
$$;
create function t.guest() returns void language sql as $$
  select set_config('role', 'anon', false), set_config('request.jwt.claim.sub', '', false)
$$;
create function t.su() returns void language sql as $$
  select set_config('role', 'none', false), set_config('request.jwt.claim.sub', '', false)
$$;

-- scratch storage for values shared between steps
create table t.vars (k text primary key, v text);
grant all on t.vars to public;
create function t.set(p_k text, p_v text) returns void language sql as $$
  insert into t.vars values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create function t.get(p_k text) returns text language sql as $$ select v from t.vars where k = p_k $$;

-- fixed ids
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.com', '{"full_name":"Alice","role":"admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.com', '{"full_name":"Bob"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com', '{}');
select public.grant_admin('admin@example.com');
