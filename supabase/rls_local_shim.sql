-- Local Supabase-compatible shim for RLS tests. No production data.
create schema if not exists auth;

create table if not exists auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then
        create role anon nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then
        create role authenticated nologin;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
        create role service_role nologin bypassrls;
    end if;
end
$$;

grant usage on schema public to anon, authenticated, service_role;
-- Mirrors the hosted platform: even with "grant API access automatically"
-- disabled, new tables in public get TRUNCATE/TRIGGER/REFERENCES for the API
-- roles (seen on a fresh project, 2026-12-01). Migrations must revoke them.
alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated;
grant usage on schema auth to authenticated, service_role;
grant select on auth.users to authenticated;

-- Stand-in for the platform's rls_auto_enable() (event trigger function that
-- Supabase creates with default PUBLIC EXECUTE). Body is irrelevant here; the
-- suite only checks that migrations revoke EXECUTE from the API roles.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
    null;
end;
$$;
