-- Records who asked to stop receiving return reminders ("aviso de retorno").
--   * customers.reminders_opt_out_at: when the current refusal was recorded
--     (null while the customer accepts reminders).
--   * customer_opt_out_events: append-only history of every change, with the
--     account that recorded it. Proof that a refusal was honored (LGPD,
--     art. 18, and the opt-out of the legitimate-interest basis, art. 10).
-- Both are filled by a trigger, so neither the API nor the owner can forge or
-- skip the record. Keep transaction control out of this file.

alter table public.customers
    add column if not exists reminders_opt_out_at timestamptz;

comment on column public.customers.reminders_opt_out_at is
'Quando a recusa atual de avisos de retorno foi registrada (null = aceita avisos). Preenchida por trigger.';

create table if not exists public.customer_opt_out_events (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null
        references public.barbershops(id) on delete cascade,
    customer_id uuid not null,
    opted_out boolean not null,
    recorded_by uuid
        references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),

    -- Composite FK: an event can never point to another tenant's customer.
    constraint customer_opt_out_events_customer_fkey
        foreign key (customer_id, profile_id)
        references public.customers(id, profile_id) on delete cascade
);

comment on table public.customer_opt_out_events is
'Histórico de recusas de avisos de retorno (quem registrou e quando). Somente o trigger grava.';

create index if not exists customer_opt_out_events_customer_created_idx
    on public.customer_opt_out_events (profile_id, customer_id, created_at desc);

alter table public.customer_opt_out_events enable row level security;

revoke all on table public.customer_opt_out_events from public, anon, authenticated;
grant select on table public.customer_opt_out_events to authenticated;

drop policy if exists "Owners can read their opt-out events" on public.customer_opt_out_events;
create policy "Owners can read their opt-out events"
    on public.customer_opt_out_events for select to authenticated
    using (
        exists (
            select 1 from public.barbershops b
             where b.id = profile_id and b.user_id = (select auth.uid())
        )
    );

drop policy if exists "Subscription required for panel data" on public.customer_opt_out_events;
create policy "Subscription required for panel data"
    on public.customer_opt_out_events
    as restrictive
    for all
    to authenticated
    using ((select public.billing_caller_has_access()))
    with check ((select public.billing_caller_has_access()));

create or replace function public.customers_record_opt_out()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if new.reminders_opt_out is distinct from old.reminders_opt_out then
        new.reminders_opt_out_at := case when new.reminders_opt_out then now() else null end;
        insert into public.customer_opt_out_events (profile_id, customer_id, opted_out, recorded_by)
        values (new.profile_id, new.id, new.reminders_opt_out, (select auth.uid()));
    else
        -- Only the trigger sets the timestamp.
        new.reminders_opt_out_at := old.reminders_opt_out_at;
    end if;
    return new;
end;
$function$;

revoke all on function public.customers_record_opt_out() from public, anon, authenticated;

drop trigger if exists customers_record_opt_out on public.customers;
create trigger customers_record_opt_out
    before update on public.customers
    for each row execute function public.customers_record_opt_out();
