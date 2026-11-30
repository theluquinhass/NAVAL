-- Enforce the NAVAL subscription in the database, not only in Express.
--
-- Until now the paywall lived only in the backend middleware
-- (requireSubscription). An owner whose barbershop has no access could call
-- PostgREST directly with their own JWT and the public publishable key and keep
-- using services, customers, agenda, finance and products for free.
--
-- What this migration does:
--   1. RESTRICTIVE policies `to authenticated` on every tenant data table used
--      by the panel: rows are only visible/writable when the caller's
--      barbershop has access (public.billing_caller_has_access(), built on
--      public.billing_has_access()). Restrictive policies are ANDed with the
--      existing permissive ones, so tenant isolation is unchanged and the
--      paywall is added on top. Side effect: the "Public can read working
--      hours" policy no longer shows hours to an authenticated user whose own
--      barbershop is blocked or missing (public booking reads as anon).
--      Not restricted (a blocked owner still needs them):
--        barbershops            (profile read/update, setup while 'pending')
--        billing_subscriptions  (status screen / billing_owner_status())
--        billing_events         (no API access at all)
--      The `anon` role is untouched: public booking keeps its own policies
--      (the anon insert policy already checks billing_has_access()).
--   2. SECURITY DEFINER RPCs executable by `authenticated` bypass RLS, so they
--      now refuse a barbershop without access through
--      public.billing_require_access():
--        products_authenticated_profile_id() (helper used by every product RPC:
--          products_list_catalog, products_create_product,
--          products_update_product, products_set_active,
--          products_delete_product, products_record_movement,
--          products_create_sale, products_refund_sale)
--        finance_period_totals(uuid, timestamptz, timestamptz)
--        products_finance_period_totals(uuid, timestamptz, timestamptz)
--      Exempt on purpose: billing_has_access, billing_owner_status (invoker),
--      get_public_barbershop and get_public_busy_times(text, text) (public
--      booking, anon path; they expose booking_enabled / busy slots only).
--      SECURITY INVOKER RPCs (replace_barbershop_working_hours,
--      customer_return_statuses) are covered by the restrictive policies.
--
-- ERROR CONTRACT for "no subscription" raised by RPCs:
--   SQLSTATE 'PT402', message 'SUBSCRIPTION_REQUIRED'.
--   PostgREST turns any 'PTxyz' SQLSTATE into HTTP status xyz, so a direct
--   PostgREST call answers HTTP 402; supabase-js exposes error.code = 'PT402'.
--   The backend maps it to 402 { code: 'SUBSCRIPTION_REQUIRED' }.
--   Direct table access by a blocked owner follows normal RLS semantics:
--   SELECT/UPDATE/DELETE see zero rows, INSERT fails with 42501.
--
-- Also in this migration:
--   3. Re-asserts the removal of the legacy
--      get_public_busy_times(uuid, timestamptz, timestamptz) overload (recreated
--      and granted to anon by 202611250014, dropped by 202611250015). The
--      backend only calls get_public_busy_times(p_slug text, p_date text).
--   4. Length CHECKs on appointments.customer_name (<= 100) and
--      customer_phone (<= 25), matching apps/backend/src/validation/
--      appointmentValidation.js.
--
-- Depends on 202611290004_billing_subscriptions.sql (billing_has_access) and
-- must be applied after 202611290004..0007.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

-- ---------------------------------------------------------------------------
-- Guard used by SECURITY DEFINER RPCs.
-- ---------------------------------------------------------------------------

create or replace function public.billing_require_access(p_barbershop_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $function$
begin
    if not public.billing_has_access(p_barbershop_id) then
        raise exception 'SUBSCRIPTION_REQUIRED'
            using errcode = 'PT402',
                  detail = 'A assinatura do NAVAL desta barbearia está inativa.',
                  hint = 'Regularize o pagamento para continuar.';
    end if;
end;
$function$;

comment on function public.billing_require_access(uuid) is
'Levanta SUBSCRIPTION_REQUIRED (SQLSTATE PT402 -> HTTP 402) quando a barbearia não tem acesso. Uso interno das RPCs SECURITY DEFINER.';

-- Internal helper: not callable through /rest/v1/rpc.
revoke all on function public.billing_require_access(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. RESTRICTIVE subscription policies on tenant data tables.
-- ---------------------------------------------------------------------------

-- "Does the caller's barbershop have access?" Policies call it as
-- `(select public.billing_caller_has_access())`, so PostgreSQL evaluates it
-- once per statement (InitPlan) instead of once per row: calling
-- billing_has_access(profile_id) per row cost ~30 us/row (600 ms for 20k
-- customers). It is equivalent for tenant rows because the permissive
-- policies already limit an owner to their own barbershop and a user owns at
-- most one barbershop (barbershops.user_id is unique).
-- Callers without a barbershop get false (they have no tenant data anyway).
create or replace function public.billing_caller_has_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
    select exists (
        select 1
          from public.barbershops b
         where b.user_id = (select auth.uid())
           and public.billing_has_access(b.id)
    );
$function$;

comment on function public.billing_caller_has_access() is
'true quando a barbearia do usuário autenticado tem acesso ao NAVAL. Usada pelas policies RESTRICTIVE do painel.';

-- authenticated needs EXECUTE because the restrictive policies call it. It
-- only reveals the caller's own access flag (same as billing_owner_status()).
revoke all on function public.billing_caller_has_access() from public, anon;
grant execute on function public.billing_caller_has_access() to authenticated;

do $migration$
declare
    v_table text;
begin
    foreach v_table in array array[
        'services',
        'barbershop_working_hours',
        'appointments',
        'customers',
        'customer_reminders',
        'payments',
        'payment_refunds',
        'expenses',
        'expense_categories',
        'products',
        'inventory_movements',
        'sales',
        'sale_items'
    ]
    loop
        execute format(
            'drop policy if exists "Subscription required for panel data" on public.%I',
            v_table
        );
        execute format(
            'create policy "Subscription required for panel data" on public.%I
                 as restrictive
                 for all
                 to authenticated
                 using ((select public.billing_caller_has_access()))
                 with check ((select public.billing_caller_has_access()))',
            v_table
        );
    end loop;
end;
$migration$;

-- ---------------------------------------------------------------------------
-- 2. SECURITY DEFINER RPCs refuse barbershops without access.
-- ---------------------------------------------------------------------------

-- Every product RPC resolves the caller's barbershop through this helper, so
-- guarding it guards products_list_catalog, products_create_product,
-- products_update_product, products_set_active, products_delete_product,
-- products_record_movement, products_create_sale and products_refund_sale.
create or replace function public.products_authenticated_profile_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
    v_profile_id uuid;
begin
    select b.id
      into strict v_profile_id
      from public.barbershops b
     where b.user_id = (select auth.uid());

    perform public.billing_require_access(v_profile_id);

    return v_profile_id;
exception
    when no_data_found then
        raise exception 'BARBERSHOP_NOT_FOUND' using errcode = 'P0002';
    when too_many_rows then
        raise exception 'BARBERSHOP_AMBIGUOUS' using errcode = 'P0003';
end;
$function$;

revoke all on function public.products_authenticated_profile_id()
    from public, anon, authenticated;

create or replace function public.finance_period_totals(
    p_profile_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_result jsonb;
begin
    if p_from is null or p_to is null or p_from >= p_to then
        raise exception 'PERIODO_INVALIDO' using errcode = '22023';
    end if;

    if not exists (
        select 1
          from public.barbershops b
         where b.id = p_profile_id
           and b.user_id = (select auth.uid())
    ) then
        raise exception 'BARBERSHOP_NOT_FOUND' using errcode = 'P0002';
    end if;

    perform public.billing_require_access(p_profile_id);

    select pg_catalog.jsonb_build_object(
        'revenue_cents', coalesce(pg_catalog.sum(pg_catalog.round(p.amount * 100))::bigint, 0),
        'payments_count', pg_catalog.count(*)::bigint
    )
      into v_result
      from public.payments p
     where p.profile_id = p_profile_id
       and p.paid_at >= p_from
       and p.paid_at < p_to;

    v_result := v_result || pg_catalog.jsonb_build_object(
        'refunds_cents', coalesce((
            select pg_catalog.sum(pg_catalog.round(r.amount * 100))::bigint
              from public.payment_refunds r
             where r.profile_id = p_profile_id
               and r.refunded_at >= p_from
               and r.refunded_at < p_to
        ), 0),
        'refunds_count', (
            select pg_catalog.count(*)::bigint
              from public.payment_refunds r
             where r.profile_id = p_profile_id
               and r.refunded_at >= p_from
               and r.refunded_at < p_to
        )
    );

    v_result := v_result || pg_catalog.jsonb_build_object(
        'expense_cents', coalesce((
            select pg_catalog.sum(pg_catalog.round(e.amount * 100))::bigint
              from public.expenses e
             where e.profile_id = p_profile_id
               and e.spent_at >= p_from
               and e.spent_at < p_to
        ), 0),
        'expenses_count', (
            select pg_catalog.count(*)::bigint
              from public.expenses e
             where e.profile_id = p_profile_id
               and e.spent_at >= p_from
               and e.spent_at < p_to
        )
    );

    return v_result;
end;
$function$;

create or replace function public.products_finance_period_totals(
    p_profile_id uuid,
    p_from timestamptz,
    p_to timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_result jsonb;
begin
    if p_from is null or p_to is null or p_from >= p_to then
        raise exception 'PERIODO_INVALIDO' using errcode = '22023';
    end if;

    if not exists (
        select 1
          from public.barbershops b
         where b.id = p_profile_id
           and b.user_id = (select auth.uid())
    ) then
        raise exception 'BARBERSHOP_NOT_FOUND' using errcode = 'P0002';
    end if;

    perform public.billing_require_access(p_profile_id);

    v_result := pg_catalog.jsonb_build_object(
        'gross_revenue_cents', coalesce((
            select pg_catalog.sum(pg_catalog.round(p.amount * 100))::bigint
              from public.payments p
             where p.profile_id = p_profile_id
               and p.source_type = 'product_sale'
               and p.paid_at >= p_from
               and p.paid_at < p_to
        ), 0),
        'payments_count', (
            select pg_catalog.count(*)::bigint
              from public.payments p
             where p.profile_id = p_profile_id
               and p.source_type = 'product_sale'
               and p.paid_at >= p_from
               and p.paid_at < p_to
        )
    );

    v_result := v_result || pg_catalog.jsonb_build_object(
        'refunds_cents', coalesce((
            select pg_catalog.sum(pg_catalog.round(r.amount * 100))::bigint
              from public.payment_refunds r
             where r.profile_id = p_profile_id
               and r.refunded_at >= p_from
               and r.refunded_at < p_to
               and exists (
                   select 1
                     from public.payments p
                    where p.id = r.payment_id
                      and p.profile_id = p_profile_id
                      and p.source_type = 'product_sale'
               )
        ), 0),
        'refunds_count', (
            select pg_catalog.count(*)::bigint
              from public.payment_refunds r
             where r.profile_id = p_profile_id
               and r.refunded_at >= p_from
               and r.refunded_at < p_to
               and exists (
                   select 1
                     from public.payments p
                    where p.id = r.payment_id
                      and p.profile_id = p_profile_id
                      and p.source_type = 'product_sale'
               )
        )
    );

    v_result := v_result || pg_catalog.jsonb_build_object(
        'purchase_expenses_cents', coalesce((
            select pg_catalog.sum(pg_catalog.round(e.amount * 100))::bigint
              from public.expenses e
             where e.profile_id = p_profile_id
               and e.source_type = 'stock_entry'
               and e.spent_at >= p_from
               and e.spent_at < p_to
        ), 0),
        'purchases_count', (
            select pg_catalog.count(*)::bigint
              from public.expenses e
             where e.profile_id = p_profile_id
               and e.source_type = 'stock_entry'
               and e.spent_at >= p_from
               and e.spent_at < p_to
        ),
        'sales_count', (
            select pg_catalog.count(*)::bigint
              from public.sales s
             where s.profile_id = p_profile_id
               and s.sold_at >= p_from
               and s.sold_at < p_to
        )
    );

    return v_result;
end;
$function$;

revoke all on function public.finance_period_totals(uuid, timestamptz, timestamptz)
    from public, anon, authenticated;
grant execute on function public.finance_period_totals(uuid, timestamptz, timestamptz)
    to authenticated;

revoke all on function public.products_finance_period_totals(uuid, timestamptz, timestamptz)
    from public, anon, authenticated;
grant execute on function public.products_finance_period_totals(uuid, timestamptz, timestamptz)
    to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Legacy public busy-times overload (tenant chosen by client-supplied id).
-- ---------------------------------------------------------------------------

drop function if exists public.get_public_busy_times(uuid, timestamptz, timestamptz);

-- ---------------------------------------------------------------------------
-- 4. Length limits on public booking fields (same limits as the API).
-- ---------------------------------------------------------------------------

do $migration$
begin
    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.appointments'::regclass
           and conname = 'appointments_customer_name_length_check'
    ) then
        alter table public.appointments
            add constraint appointments_customer_name_length_check
            check (char_length(customer_name) <= 100) not valid;
    end if;

    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.appointments'::regclass
           and conname = 'appointments_customer_phone_length_check'
    ) then
        alter table public.appointments
            add constraint appointments_customer_phone_length_check
            check (char_length(customer_phone) <= 25) not valid;
    end if;
end;
$migration$;

-- Fails (and rolls back the whole migration) if an existing row is too long.
alter table public.appointments validate constraint appointments_customer_name_length_check;
alter table public.appointments validate constraint appointments_customer_phone_length_check;
