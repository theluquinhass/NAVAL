-- New barbershops start on a 30-day free trial, with no card and no charge.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Until now every new barbershop started 'pending' (no access until the
-- first payment). The row is now a 'trial' whose last free day is the sign-up
-- day (America/Fortaleza) + 30, the same rule as a trial granted in the admin
-- panel. Access, the paywall after the trial and "subscribe during the trial,
-- charged only when it ends" already follow the 'trial' status
-- (202612020001). Existing rows are not touched: only new sign-ups.

create or replace function public.billing_create_pending_subscription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_trial_days constant integer := 30;
begin
    insert into public.billing_subscriptions (barbershop_id, status, current_period_end)
    values (
        new.id,
        'trial',
        (pg_catalog.now() at time zone 'America/Fortaleza')::date + v_trial_days
    )
    on conflict (barbershop_id) do nothing;
    return new;
end;
$$;

revoke all on function public.billing_create_pending_subscription() from public, anon, authenticated;

comment on function public.billing_create_pending_subscription() is
'Cria a assinatura de uma barbearia nova: teste grátis de 30 dias (sem cartão).';
