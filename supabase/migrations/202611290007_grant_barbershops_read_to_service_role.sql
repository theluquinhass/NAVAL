-- The admin panel (apps/backend/src/services/adminStore.js) lists every
-- barbershop with its subscription using the service_role key. Recent
-- Supabase projects grant nothing to service_role by default, so the panel
-- failed with "permission denied for table barbershops" (42501).
-- Read-only: adminStore.js never writes tenant data (see AGENTS.md).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

grant select on table public.barbershops to service_role;
