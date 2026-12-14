-- When the card reactivation checkout was opened.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- The Asaas Checkout expires after 60 minutes. Without its creation time an
-- abandoned checkout kept the owner's panel on "Estamos confirmando seu
-- cartão" until access ran out (and blocked free days in the admin panel).
-- The API treats a checkout older than its lifetime as gone. Written only by
-- the API (service_role exception in billingStore.js), like the other columns.

alter table public.billing_subscriptions
    add column if not exists asaas_checkout_created_at timestamptz;

comment on column public.billing_subscriptions.asaas_checkout_created_at is
'Quando o checkout de cartão (asaas_checkout_id) foi aberto; depois de 60 minutos ele expirou no Asaas.';
