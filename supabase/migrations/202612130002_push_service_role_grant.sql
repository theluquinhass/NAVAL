-- Booking pushes were never sent: the API could not read the owner's devices.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- The public booking runs as anon, so the "new booking" push reads the owner's
-- devices with the service_role client (notificationStore.js, documented
-- exception) and drops the ones the push service reports as gone. Recent
-- Supabase projects grant nothing to service_role by default (see
-- 202611290005), so every read failed with "permission denied" and was only
-- logged. The owner's own test push worked because it uses the owner's JWT.

grant select, delete on table public.push_subscriptions to service_role;
