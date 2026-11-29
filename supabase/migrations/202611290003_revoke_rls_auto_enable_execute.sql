-- rls_auto_enable() is created by the Supabase platform (event trigger
-- "ensure_rls" turns RLS on for new tables in public). It is SECURITY DEFINER
-- and, by default, executable by PUBLIC, so the security advisor flags it as
-- reachable through /rest/v1/rpc (lints 0028/0029).
--
-- Event triggers do not check EXECUTE when they fire, so revoking it from the
-- API roles keeps the trigger working. The function may not exist (local
-- Postgres, or a project without the feature), hence the guard.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

do $migration$
begin
    if to_regprocedure('public.rls_auto_enable()') is null then
        raise notice 'public.rls_auto_enable() não existe; nada a revogar.';
        return;
    end if;

    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

    if has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
       or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute') then
        raise exception 'public.rls_auto_enable() ainda é executável por anon/authenticated.';
    end if;
end;
$migration$;
