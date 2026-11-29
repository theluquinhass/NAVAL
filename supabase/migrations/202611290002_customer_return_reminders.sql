-- "Aviso de retorno" (docs/specs/aviso-de-retorno.md):
--   * per-barbershop return interval and reminder template;
--   * per-customer opt-out;
--   * append-only log of WhatsApp reminders the owner confirmed sending;
--   * customer_return_statuses(): the return status is computed here, under
--     the caller's RLS (security invoker), with "today" in America/Fortaleza.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

alter table public.barbershops
    add column if not exists return_interval_days integer not null default 30,
    add column if not exists reminder_template text;

alter table public.barbershops
    drop constraint if exists barbershops_return_interval_days_check,
    add constraint barbershops_return_interval_days_check
        check (return_interval_days between 1 and 365),
    drop constraint if exists barbershops_reminder_template_check,
    add constraint barbershops_reminder_template_check
        check (
            reminder_template is null
            or (length(btrim(reminder_template)) > 0 and length(reminder_template) <= 600)
        );

alter table public.customers
    add column if not exists reminders_opt_out boolean not null default false;

-- customers uses column-level grants (see 202611250002_customers.sql).
grant update (reminders_opt_out) on public.customers to authenticated;

create table if not exists public.customer_reminders (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null
        references public.barbershops(id) on delete cascade,
    customer_id uuid not null,
    sent_by uuid not null
        references auth.users(id) on delete cascade,
    channel text not null default 'whatsapp' check (channel = 'whatsapp'),
    message text not null
        check (length(btrim(message)) > 0 and length(message) <= 1000),
    idempotency_key uuid not null,
    created_at timestamptz not null default now(),

    -- Composite FK: a reminder can never point to another tenant's customer.
    constraint customer_reminders_customer_fkey
        foreign key (customer_id, profile_id)
        references public.customers(id, profile_id) on delete cascade,
    constraint customer_reminders_idempotency_key_key
        unique (profile_id, idempotency_key)
);

comment on table public.customer_reminders is
'Avisos de retorno que o dono confirmou ter enviado pelo WhatsApp. Somente inserção.';

create index if not exists customer_reminders_customer_created_idx
    on public.customer_reminders (profile_id, customer_id, created_at desc);

create index if not exists appointments_profile_customer_starts_idx
    on public.appointments (profile_id, customer_id, starts_at);

alter table public.customer_reminders enable row level security;

revoke all on table public.customer_reminders from public, anon, authenticated;
grant select, insert on table public.customer_reminders to authenticated;

drop policy if exists "Owners can read their reminders" on public.customer_reminders;
create policy "Owners can read their reminders"
    on public.customer_reminders for select to authenticated
    using (
        exists (
            select 1 from public.barbershops b
             where b.id = profile_id and b.user_id = (select auth.uid())
        )
    );

drop policy if exists "Owners can record their reminders" on public.customer_reminders;
create policy "Owners can record their reminders"
    on public.customer_reminders for insert to authenticated
    with check (
        sent_by = (select auth.uid())
        and exists (
            select 1 from public.barbershops b
             where b.id = profile_id and b.user_id = (select auth.uid())
        )
    );

-- Return status per customer. Rules (first match wins):
--   scheduled  : has a confirmed appointment starting at/after p_now
--   no_history : no confirmed appointment before p_now (cancelled/no_show ignored)
--   opted_out  : customers.reminders_opt_out
--   on_time    : calendar days since last visit < barbershops.return_interval_days
--   notified   : last reminder less than 7 calendar days ago
--   due        : otherwise
-- Calendar days use America/Fortaleza. p_now exists for deterministic tests.
create or replace function public.customer_return_statuses(
    p_search text default null,
    p_only_due boolean default false,
    p_customer_id uuid default null,
    p_limit integer default 500,
    p_offset integer default 0,
    p_now timestamptz default now()
)
returns table (
    id uuid,
    name text,
    phone text,
    phone_normalized text,
    reminders_opt_out boolean,
    created_at timestamptz,
    updated_at timestamptz,
    return_status text,
    last_visit_at timestamptz,
    last_visit_service text,
    next_appointment_at timestamptz,
    days_since_visit integer,
    last_reminder_at timestamptz,
    return_interval_days integer,
    total_count bigint,
    due_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $function$
    with shop as (
        select b.id, b.return_interval_days
          from public.barbershops b
         where b.user_id = (select auth.uid())
    ),
    today as (
        select (p_now at time zone 'America/Fortaleza')::date as d
    ),
    base as (
        select c.id, c.profile_id, c.name, c.phone, c.phone_normalized,
               c.reminders_opt_out, c.created_at, c.updated_at,
               s.return_interval_days
          from public.customers c
          join shop s on s.id = c.profile_id
         where (p_customer_id is null or c.id = p_customer_id)
           and (
               coalesce(btrim(p_search), '') = ''
               or c.name operator(pg_catalog.~~*) ('%' || btrim(p_search) || '%')
               or c.phone operator(pg_catalog.~~*) ('%' || btrim(p_search) || '%')
           )
    ),
    enriched as (
        select b.*,
               last_visit.starts_at as last_visit_at,
               last_visit.service_name as last_visit_service,
               next_visit.starts_at as next_appointment_at,
               last_reminder.created_at as last_reminder_at,
               case
                   when last_visit.starts_at is null then null
                   else (select d from today)
                        - (last_visit.starts_at at time zone 'America/Fortaleza')::date
               end as days_since_visit,
               case
                   when last_reminder.created_at is null then null
                   else (select d from today)
                        - (last_reminder.created_at at time zone 'America/Fortaleza')::date
               end as days_since_reminder
          from base b
          left join lateral (
              select a.starts_at, sv.name as service_name
                from public.appointments a
                left join public.services sv on sv.id = a.service_id
               where a.profile_id = b.profile_id
                 and a.customer_id = b.id
                 and a.status = 'confirmed'
                 and a.starts_at < p_now
               order by a.starts_at desc
               limit 1
          ) last_visit on true
          left join lateral (
              select a.starts_at
                from public.appointments a
               where a.profile_id = b.profile_id
                 and a.customer_id = b.id
                 and a.status = 'confirmed'
                 and a.starts_at >= p_now
               order by a.starts_at asc
               limit 1
          ) next_visit on true
          left join lateral (
              select r.created_at
                from public.customer_reminders r
               where r.profile_id = b.profile_id
                 and r.customer_id = b.id
               order by r.created_at desc
               limit 1
          ) last_reminder on true
    ),
    classified as (
        select e.*,
               case
                   when e.next_appointment_at is not null then 'scheduled'
                   when e.last_visit_at is null then 'no_history'
                   when e.reminders_opt_out then 'opted_out'
                   when e.days_since_visit < e.return_interval_days then 'on_time'
                   when e.days_since_reminder is not null and e.days_since_reminder < 7 then 'notified'
                   else 'due'
               end as return_status
          from enriched e
    )
    select c.id, c.name, c.phone, c.phone_normalized, c.reminders_opt_out,
           c.created_at, c.updated_at, c.return_status, c.last_visit_at,
           c.last_visit_service, c.next_appointment_at, c.days_since_visit,
           c.last_reminder_at, c.return_interval_days,
           count(*) over () as total_count,
           count(*) filter (where c.return_status = 'due') over () as due_count
      from classified c
     where not p_only_due or c.return_status = 'due'
     order by
           case when p_only_due then c.days_since_visit end desc nulls last,
           c.name asc,
           c.id asc
     limit greatest(coalesce(p_limit, 500), 0)
    offset greatest(coalesce(p_offset, 0), 0);
$function$;

revoke all on function public.customer_return_statuses(text, boolean, uuid, integer, integer, timestamptz)
    from public, anon;
grant execute on function public.customer_return_statuses(text, boolean, uuid, integer, integer, timestamptz)
    to authenticated;
