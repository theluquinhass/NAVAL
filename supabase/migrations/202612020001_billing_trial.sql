-- Adds the "trial" (teste grátis) subscription status, granted by the admin
-- panel for a chosen number of days.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- A trial row keeps its last free day in current_period_end. Access lasts up
-- to and including that day, with no grace period; afterwards the barbershop
-- sees the paywall like a 'pending' one. Every RLS policy and RPC built on
-- billing_has_access() follows automatically.

do $migration$
declare
    v_constraint record;
begin
    for v_constraint in
        select c.conname
          from pg_constraint c
         where c.conrelid = 'public.billing_subscriptions'::regclass
           and c.contype = 'c'
           and pg_get_constraintdef(c.oid) ilike '%status%'
    loop
        execute format(
            'alter table public.billing_subscriptions drop constraint %I',
            v_constraint.conname
        );
    end loop;
end;
$migration$;

alter table public.billing_subscriptions
    add constraint billing_subscriptions_status_check
    check (status in ('pending', 'active', 'past_due', 'canceled', 'exempt', 'trial'));

do $migration$
begin
    if not exists (
        select 1
          from pg_constraint c
         where c.conrelid = 'public.billing_subscriptions'::regclass
           and c.conname = 'billing_subscriptions_status_check'
           and c.contype = 'c'
           and c.convalidated
    ) then
        raise exception 'billing_subscriptions_status_check precisa existir e estar validada.';
    end if;
end;
$migration$;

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
                   when 'trial' then s.current_period_end >= (select d from today)
                   else false
               end
          from public.billing_subscriptions s
         where s.barbershop_id = p_barbershop_id
    ), false);
$$;

-- create or replace keeps the existing grants; restate them for clarity.
revoke all on function public.billing_has_access(uuid) from public;
grant execute on function public.billing_has_access(uuid) to anon, authenticated;

comment on column public.billing_subscriptions.status is
'pending: aguardando 1º pagamento; active: em dia; past_due: atrasada (7 dias de carência); '
'canceled: cancelada (acesso até current_period_end); exempt: isenta; '
'trial: teste grátis (acesso até current_period_end, inclusive).';

-- Admin overrides (status changes, trials) are audited in billing_events.
-- Barbershops without an Asaas subscription had no way to list them, so the
-- audit rows now carry the barbershop. Webhook rows keep it null.
alter table public.billing_events
    add column if not exists barbershop_id uuid
        references public.barbershops(id) on delete cascade;

create index if not exists billing_events_barbershop_received_idx
    on public.billing_events (barbershop_id, received_at desc)
    where barbershop_id is not null;
