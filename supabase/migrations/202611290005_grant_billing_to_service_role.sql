-- The billing module (apps/backend/src/services/billingStore.js) talks to the
-- billing tables with the service_role key. Recent Supabase projects no longer
-- grant table privileges to service_role by default, so the backend got
-- "permission denied for table billing_subscriptions" (42501) on checkout.
--
-- Grant only what billingStore.js does:
--   billing_subscriptions: read and update (rows are created by the
--     billing_create_pending_subscription() trigger, never deleted by the API)
--   billing_events: read and insert (idempotent upsert with ignoreDuplicates)
-- anon/authenticated privileges are unchanged.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

grant select, update on table public.billing_subscriptions to service_role;
grant select, insert on table public.billing_events to service_role;
