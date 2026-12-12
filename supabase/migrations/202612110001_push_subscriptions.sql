-- Push notifications on the owner's phone (Web Push).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Each row is one device (browser) of a barbershop owner that accepted push
-- notifications. The API sends a push to these devices when a customer books
-- through the public link. The endpoint is an address of a push service
-- (Google, Mozilla, Apple, Microsoft); the server POSTs to it, so only those
-- hosts are accepted (no requests to arbitrary or internal addresses).
-- Writes go only through push_subscribe / push_unsubscribe; the public booking
-- (anon) reaches these rows through the documented service_role exception.

create table if not exists public.push_subscriptions (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null references public.barbershops(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    endpoint text not null,
    p256dh text not null,
    auth_secret text not null,
    user_agent text,
    created_at timestamptz not null default now(),
    constraint push_subscriptions_endpoint_key unique (endpoint),
    constraint push_subscriptions_endpoint_check check (
        length(endpoint) <= 1000
        and endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
    ),
    constraint push_subscriptions_p256dh_check check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
    constraint push_subscriptions_auth_check check (auth_secret ~ '^[A-Za-z0-9_-]{16,30}={0,2}$'),
    constraint push_subscriptions_user_agent_check check (user_agent is null or length(user_agent) <= 300)
);

comment on table public.push_subscriptions is
'Aparelhos do dono que recebem notificação push de agendamento novo. Gravação só pelas funções push_subscribe/push_unsubscribe.';

create index if not exists push_subscriptions_profile_created_idx
    on public.push_subscriptions (profile_id, created_at desc);

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select on table public.push_subscriptions to authenticated;

drop policy if exists "Owners can read their push devices" on public.push_subscriptions;
create policy "Owners can read their push devices"
    on public.push_subscriptions for select to authenticated
    using (
        user_id = (select auth.uid())
        and exists (
            select 1 from public.barbershops b
             where b.id = profile_id and b.user_id = (select auth.uid())
        )
    );

-- Saves this device for the caller's barbershop. A device that belonged to
-- another account (same browser, new login) now belongs to the caller. Keeps
-- at most 10 devices per barbershop, dropping the oldest.
create or replace function public.push_subscribe(
    p_endpoint text,
    p_p256dh text,
    p_auth text,
    p_user_agent text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_user_id uuid := (select auth.uid());
    v_profile_id uuid;
    v_max_devices constant integer := 10;
begin
    if v_user_id is null then
        raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
    end if;

    select b.id into v_profile_id from public.barbershops b where b.user_id = v_user_id;
    if v_profile_id is null then
        raise exception 'BARBERSHOP_NOT_FOUND' using errcode = 'P0002';
    end if;
    -- Same rule as the other panel RPCs (202611300001): PT402 without access.
    -- Unsubscribing stays free, so a blocked owner can still turn it off.
    perform public.billing_require_access(v_profile_id);

    insert into public.push_subscriptions (profile_id, user_id, endpoint, p256dh, auth_secret, user_agent)
    values (v_profile_id, v_user_id, p_endpoint, p_p256dh, p_auth, nullif(left(btrim(p_user_agent), 300), ''))
    on conflict (endpoint) do update
       set profile_id = excluded.profile_id,
           user_id = excluded.user_id,
           p256dh = excluded.p256dh,
           auth_secret = excluded.auth_secret,
           user_agent = excluded.user_agent,
           created_at = now();

    delete from public.push_subscriptions s
     where s.profile_id = v_profile_id
       and s.id not in (
           select k.id from public.push_subscriptions k
            where k.profile_id = v_profile_id
            order by k.created_at desc, k.id
            limit v_max_devices
       );
end;
$function$;

revoke all on function public.push_subscribe(text, text, text, text) from public, anon, authenticated;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;

-- Removes this device, only if it belongs to the caller.
create or replace function public.push_unsubscribe(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if (select auth.uid()) is null then
        raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
    end if;
    delete from public.push_subscriptions s
     where s.endpoint = p_endpoint and s.user_id = (select auth.uid());
end;
$function$;

revoke all on function public.push_unsubscribe(text) from public, anon, authenticated;
grant execute on function public.push_unsubscribe(text) to authenticated;

-- The owner's data export (LGPD art. 18) also lists the push devices.
create or replace function public.account_export()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
    v_user_id uuid := (select auth.uid());
    v_profile_id uuid;
    v_result jsonb;
begin
    if v_user_id is null then
        raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
    end if;

    select b.id into v_profile_id from public.barbershops b where b.user_id = v_user_id;

    select jsonb_build_object(
        'exported_at', now(),
        'account', (select jsonb_build_object('id', u.id, 'email', u.email) from auth.users u where u.id = v_user_id),
        'barbershop', (select to_jsonb(b) from public.barbershops b where b.id = v_profile_id),
        'subscription', (
            select jsonb_build_object('status', s.status, 'billing_type', s.billing_type,
                                      'current_period_end', s.current_period_end, 'canceled_at', s.canceled_at)
              from public.billing_subscriptions s where s.barbershop_id = v_profile_id
        ),
        'services', (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]') from public.services t where t.profile_id = v_profile_id),
        'working_hours', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.barbershop_working_hours t where t.profile_id = v_profile_id),
        'customers', (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]') from public.customers t where t.profile_id = v_profile_id),
        'appointments', (select coalesce(jsonb_agg(to_jsonb(t) order by t.starts_at), '[]') from public.appointments t where t.profile_id = v_profile_id),
        'customer_reminders', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.customer_reminders t where t.profile_id = v_profile_id),
        'customer_opt_out_events', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.customer_opt_out_events t where t.profile_id = v_profile_id),
        'payments', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.payments t where t.profile_id = v_profile_id),
        'payment_refunds', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.payment_refunds t where t.profile_id = v_profile_id),
        'expense_categories', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.expense_categories t where t.profile_id = v_profile_id),
        'expenses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.expenses t where t.profile_id = v_profile_id),
        'products', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.products t where t.profile_id = v_profile_id),
        'inventory_movements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.inventory_movements t where t.profile_id = v_profile_id),
        'sales', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.sales t where t.profile_id = v_profile_id),
        'sale_items', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.sale_items t where t.profile_id = v_profile_id),
        -- Push devices: address and browser, without the encryption keys.
        'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', t.endpoint, 'user_agent', t.user_agent, 'created_at', t.created_at) order by t.created_at), '[]')
                           from public.push_subscriptions t where t.profile_id = v_profile_id and t.user_id = v_user_id)
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.account_export() from public, anon, authenticated;
grant execute on function public.account_export() to authenticated;
