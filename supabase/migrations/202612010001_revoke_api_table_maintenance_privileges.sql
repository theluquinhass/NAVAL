-- The API roles (anon, authenticated) must never hold TRUNCATE, TRIGGER or
-- REFERENCES on public tables. TRUNCATE in particular ignores RLS and empties
-- a whole table for every tenant.
--
-- On the hosted platform, even with "grant API access automatically" disabled,
-- new tables in public receive these privileges by default. Tables created
-- before this repository revoked everything explicitly (barbershops, services,
-- appointments, barbershop_working_hours) kept them (seen on a fresh project on
-- 2026-12-01). They are not reachable through the Data API, but they should not
-- exist: revoke them everywhere and stop granting them to future tables.
-- Data privileges (select/insert/update/delete) are not touched here.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

alter default privileges in schema public
    revoke truncate, references, trigger on tables from anon, authenticated;
