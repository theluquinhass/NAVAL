-- Idempotency for manually recorded expenses, like payments and refunds
-- (202611250014). A retry after a lost response reuses the same key, so it
-- returns the expense saved the first time instead of a duplicate.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Apply this BEFORE deploying the backend that sends expenses.idempotency_key.

alter table public.expenses
    add column if not exists idempotency_key text;

do $migration$
begin
    if not exists (
        select 1 from pg_constraint
         where conname = 'expenses_idempotency_key_length_check'
           and conrelid = 'public.expenses'::regclass
    ) then
        alter table public.expenses
            add constraint expenses_idempotency_key_length_check
            check (idempotency_key is null or length(idempotency_key) <= 64);
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'expenses_profile_idempotency_key_key'
           and conrelid = 'public.expenses'::regclass
    ) then
        alter table public.expenses
            add constraint expenses_profile_idempotency_key_key
            unique (profile_id, idempotency_key);
    end if;
end
$migration$;
