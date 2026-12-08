-- Subscription plans: monthly (R$ 35), semiannual (R$ 175) and yearly (R$ 315).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
--   * billing_subscriptions.plan: the plan the Asaas subscription charges.
--     Existing subscriptions are monthly (the only plan until now).
--   * The price and the cycle live in the backend (billingRules.PLANS) and in
--     Asaas; access is still decided by current_period_end, which each paid
--     charge extends by the months of its plan.
--   * billing_owner_status() also returns the plan so the dashboard shows it.
--     Owners still only read the row; the plan is written by the backend.

alter table public.billing_subscriptions
    add column if not exists plan text not null default 'monthly';

alter table public.billing_subscriptions
    drop constraint if exists billing_subscriptions_plan_check;
alter table public.billing_subscriptions
    add constraint billing_subscriptions_plan_check
    check (plan in ('monthly', 'semiannual', 'yearly'));

comment on column public.billing_subscriptions.plan is
'Plano cobrado pelo Asaas: monthly (mensal), semiannual (semestral) ou yearly (anual).';

-- The return type changes, so the function must be dropped and recreated.
drop function if exists public.billing_owner_status();
create function public.billing_owner_status()
returns table (
    barbershop_id uuid,
    status text,
    has_access boolean,
    billing_type text,
    current_period_end date,
    grace_ends_on date,
    canceled_at timestamptz,
    has_asaas_subscription boolean,
    plan text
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
           s.asaas_subscription_id is not null,
           s.plan
      from public.billing_subscriptions s
      join public.barbershops b on b.id = s.barbershop_id
     where b.user_id = (select auth.uid());
$$;

revoke all on function public.billing_owner_status() from public, anon;
grant execute on function public.billing_owner_status() to authenticated;
