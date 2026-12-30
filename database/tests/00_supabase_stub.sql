-- Minimal stand-in for the parts of Supabase the migrations touch, so the schema,
-- policies and functions can be tested on a plain local PostgreSQL. NEVER run on Supabase.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema storage;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text
);
create function storage.foldername(p_name text) returns text[] language sql immutable as $$
  select case
    when strpos(p_name, '/') = 0 then array[]::text[]
    else string_to_array(regexp_replace(p_name, '/[^/]*$', ''), '/')
  end
$$;
create function storage.operation() returns text language sql stable as $$
  select current_setting('storage.operation', true)
$$;
create function storage.allow_only_operation(expected_operation text) returns boolean language sql stable as $$
  select
    case when storage.operation() like 'storage.%' then substring(storage.operation() from 9) else storage.operation() end
    =
    case when expected_operation like 'storage.%' then substring(expected_operation from 9) else expected_operation end
$$;
grant execute on function storage.foldername(text), storage.operation(), storage.allow_only_operation(text)
  to anon, authenticated, service_role;
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated, service_role;

-- Supabase grants EXECUTE on new public functions to the API roles by default; mirror that
-- so the tests prove our explicit REVOKEs are what protects internal functions.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
