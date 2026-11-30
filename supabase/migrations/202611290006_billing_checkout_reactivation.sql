-- Reactivating a canceled subscription while the paid period is still running
-- goes through an Asaas Checkout: the owner registers the card there and the
-- first charge happens only when the paid period ends. The subscription is
-- created by Asaas after the checkout, so the backend stores the checkout id
-- to recognize it later (the subscription carries it as checkoutSession).
-- Written only by the billing module (service_role); owners keep read access
-- through the existing table grant and RLS policy.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

alter table public.billing_subscriptions
    add column if not exists asaas_checkout_id text unique;

comment on column public.billing_subscriptions.asaas_checkout_id is
'Checkout do Asaas de reativação com cartão ainda não confirmado (null quando não há).';
