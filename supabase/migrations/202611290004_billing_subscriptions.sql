-- NAVAL subscription (R$ 35/month, charged through Asaas).
--   * billing_subscriptions: one row per barbershop. Owners can only read it;
--     writes come from the backend billing module (service_role), after the
--     Asaas webhook or the owner's checkout/cancel request.
--   * billing_events: Asaas webhook event ids, so a redelivered event is
--     processed once. Not exposed to anon/authenticated.
--   * billing_has_access(): single source of truth for "may this barbershop
--     use NAVAL today" (America/Fortaleza calendar days):
--       exempt            -> always
--       active / past_due -> until current_period_end + 7 days of grace
--       canceled          -> until current_period_end (already paid)
--       pending           -> never
--   * Blocked barbershops cannot receive public bookings: the anon insert
--     policy checks billing_has_access() and get_public_barbershop() exposes
--     booking_enabled so the booking page can explain it.
--   * Barbershops that exist when this migration runs become 'exempt'.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

create table if not exists public.billing_subscriptions (
    barbershop_id uuid primary key
        references public.barbershops(id) on delete cascade,
    status text not null default 'pending'
        check (status in ('pending', 'active', 'past_due', 'canceled', 'exempt')),
    asaas_customer_id text unique,
    asaas_subscription_id text unique,
    billing_type text check (billing_type in ('CREDIT_CARD', 'PIX')),
    current_period_end date,
    canceled_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

comment on table public.billing_subscriptions is
'Assinatura do NAVAL por barbearia (Asaas). Dono só lê; escrita apenas pelo backend de cobrança.';

create table if not exists public.billing_events (
    id text primary key,
    event text not null,
    asaas_payment_id text,
    asaas_subscription_id text,
    received_at timestamptz not null default now()
);

comment on table public.billing_events is
'Eventos de webhook do Asaas já processados (idempotência). Sem acesso pela API.';

alter table public.billing_subscriptions enable row level security;
alter table public.billing_events enable row level security;

revoke all on table public.billing_subscriptions from public, anon, authenticated;
revoke all on table public.billing_events from public, anon, authenticated;
grant select on table public.billing_subscriptions to authenticated;

drop policy if exists "Owners can read their subscription" on public.billing_subscriptions;
create policy "Owners can read their subscription"
    on public.billing_subscriptions for select to authenticated
    using (
        exists (
            select 1 from public.barbershops b
             where b.id = barbershop_id and b.user_id = (select auth.uid())
        )
    );

create or replace function public.billing_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists billing_subscriptions_set_updated_at on public.billing_subscriptions;
create trigger billing_subscriptions_set_updated_at
    before update on public.billing_subscriptions
    for each row execute function public.billing_set_updated_at();

-- Every new barbershop starts without access until the first payment.
create or replace function public.billing_create_pending_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.billing_subscriptions (barbershop_id, status)
    values (new.id, 'pending')
    on conflict (barbershop_id) do nothing;
    return new;
end;
$$;

revoke all on function public.billing_create_pending_subscription() from public, anon, authenticated;

drop trigger if exists barbershops_create_billing_subscription on public.barbershops;
create trigger barbershops_create_billing_subscription
    after insert on public.barbershops
    for each row execute function public.billing_create_pending_subscription();

-- Existing barbershops are the owner's own accounts: free forever.
insert into public.billing_subscriptions (barbershop_id, status)
select b.id, 'exempt'
  from public.barbershops b
on conflict (barbershop_id) do nothing;

create or replace function public.billing_has_access(p_barbershop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    with today as (
        select (now() at time zone 'America/Fortaleza')::date as d
    )
    select coalesce((
        select case s.status
                   when 'exempt' then true
                   when 'active' then s.current_period_end + 7 >= (select d from today)
                   when 'past_due' then s.current_period_end + 7 >= (select d from today)
                   when 'canceled' then s.current_period_end > (select d from today)
                   else false
               end
          from public.billing_subscriptions s
         where s.barbershop_id = p_barbershop_id
    ), false);
$$;

-- anon needs EXECUTE because the public insert policy calls it.
revoke all on function public.billing_has_access(uuid) from public;
grant execute on function public.billing_has_access(uuid) to anon, authenticated;

create or replace function public.billing_owner_status()
returns table (
    barbershop_id uuid,
    status text,
    has_access boolean,
    billing_type text,
    current_period_end date,
    grace_ends_on date,
    canceled_at timestamptz,
    has_asaas_subscription boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
    select s.barbershop_id,
           s.status,
           public.billing_has_access(s.barbershop_id),
           s.billing_type,
           s.current_period_end,
           case when s.status in ('active', 'past_due') then s.current_period_end + 7 end,
           s.canceled_at,
           s.asaas_subscription_id is not null
      from public.billing_subscriptions s
      join public.barbershops b on b.id = s.barbershop_id
     where b.user_id = (select auth.uid());
$$;

revoke all on function public.billing_owner_status() from public, anon;
grant execute on function public.billing_owner_status() to authenticated;

-- Public booking: blocked barbershops show a message and accept nothing.
drop function if exists public.get_public_barbershop(text);
create function public.get_public_barbershop(p_slug text)
returns table (id uuid, name text, slug text, booking_enabled boolean)
language sql
stable
security definer
set search_path = ''
as $$
    select b.id, b.name, b.slug, public.billing_has_access(b.id)
      from public.barbershops b
     where b.slug = p_slug
     limit 1;
$$;

revoke all on function public.get_public_barbershop(text) from public;
grant execute on function public.get_public_barbershop(text) to anon, authenticated;

drop policy if exists "Public can create confirmed appointments" on public.appointments;
create policy "Public can create confirmed appointments"
    on public.appointments for insert to anon
    with check (
        status = 'confirmed'
        and starts_at > now()
        and public.billing_has_access(profile_id)
        and exists (
            select 1
              from public.services s
             where s.id = appointments.service_id
               and s.profile_id = appointments.profile_id
               and appointments.ends_at = appointments.starts_at
                   + make_interval(mins => s.duration)
        )
        and exists (
            select 1
              from public.barbershop_working_hours h
             where h.profile_id = appointments.profile_id
               and h.day_of_week = extract(
                   dow from appointments.starts_at at time zone 'America/Fortaleza'
               )::smallint
               and (appointments.starts_at at time zone 'America/Fortaleza')::time >= h.opens_at
               and (appointments.ends_at at time zone 'America/Fortaleza')::time <= h.closes_at
        )
    );
