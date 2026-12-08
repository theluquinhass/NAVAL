-- The sign-up free trial lasts exactly 30 days, counting the sign-up day.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- 202612080001 stored sign-up day + 30 as the last free day, and
-- billing_has_access() includes that day for a 'trial': 31 days of access.
-- The Terms say "30 dias corridos, contados do dia do cadastro" and the admin
-- free days already count this way (today + days - 1). Barbershops created
-- before this migration keep the date they got.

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
        -- Day 1 is the sign-up day, so the last free day is day 30.
        (pg_catalog.now() at time zone 'America/Fortaleza')::date + (v_trial_days - 1)
    )
    on conflict (barbershop_id) do nothing;
    return new;
end;
$$;

revoke all on function public.billing_create_pending_subscription() from public, anon, authenticated;

comment on function public.billing_create_pending_subscription() is
'Cria a assinatura de uma barbearia nova: teste grátis de 30 dias, contando o dia do cadastro (sem cartão).';
