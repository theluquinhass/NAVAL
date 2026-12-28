-- Referral links, created and read only by the NAVAL admin.
--   * referral_links: one row per link (?ref=<code>). Never deleted, only
--     turned off, so the history stays.
--   * referral_signups: one row per barbershop created through a link. The
--     code travels in the sign-up metadata (auth.users.raw_user_meta_data), so
--     confirming the e-mail on another device keeps it.
--   * referral_payments: NAVAL subscription charges paid by those barbershops,
--     once per Asaas payment (CONFIRMED and RECEIVED are the same charge);
--     refunds and chargebacks mark it reversed.
--   * Deleting an account keeps only the month and the total paid in the
--     sign-up row, with nothing that identifies the barbershop.
-- No access for anon/authenticated: only the backend admin (service_role).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

create table public.referral_links (
    id uuid primary key default gen_random_uuid(),
    code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
    name text not null check (char_length(btrim(name)) between 1 and 80),
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create table public.referral_signups (
    id uuid primary key default gen_random_uuid(),
    link_id uuid not null references public.referral_links(id) on delete restrict,
    -- null = the account was deleted (see referral_anonymize_signup).
    barbershop_id uuid unique references public.barbershops(id) on delete set null,
    signed_up_at timestamptz not null default now(),
    erased_paid_total numeric(12, 2) not null default 0
);

create index referral_signups_link_idx on public.referral_signups (link_id, signed_up_at desc);

create table public.referral_payments (
    asaas_payment_id text primary key,
    signup_id uuid not null references public.referral_signups(id) on delete cascade,
    amount numeric(12, 2) not null check (amount > 0),
    paid_at timestamptz not null default now(),
    reversed_at timestamptz
);

create index referral_payments_signup_idx on public.referral_payments (signup_id);

comment on table public.referral_links is 'Links de indicação do NAVAL. Só o admin (backend) acessa.';
comment on table public.referral_signups is 'Barbearias cadastradas por um link de indicação. barbershop_id nulo = conta excluída.';
comment on table public.referral_payments is 'Assinaturas do NAVAL pagas por barbearias indicadas (uma linha por cobrança do Asaas).';

alter table public.referral_links enable row level security;
alter table public.referral_signups enable row level security;
alter table public.referral_payments enable row level security;

revoke all on table public.referral_links, public.referral_signups, public.referral_payments
    from public, anon, authenticated, service_role;
grant select, insert, update on table public.referral_links to service_role;
grant select on table public.referral_signups to service_role;

-- Attribution on sign-up. It must never stop a barbershop from being created:
-- unknown or inactive codes are ignored and any failure is only a warning.
create function public.referral_register_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.referral_signups (link_id, barbershop_id)
    select l.id, new.id
      from auth.users u
      join public.referral_links l
        on l.code = lower(btrim(u.raw_user_meta_data ->> 'referral_code')) and l.active
     where u.id = new.user_id
    on conflict (barbershop_id) do nothing;
    return new;
exception when others then
    raise warning 'referral_register_signup failed: %', sqlstate;
    return new;
end;
$$;

create trigger barbershops_register_referral
    after insert on public.barbershops
    for each row execute function public.referral_register_signup();

create function public.referral_anonymize_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_signup_id uuid;
begin
    select r.id into v_signup_id from public.referral_signups r where r.barbershop_id = old.id;
    if v_signup_id is null then
        return old;
    end if;

    update public.referral_signups r
       set erased_paid_total = r.erased_paid_total + coalesce((
               select sum(p.amount) from public.referral_payments p
                where p.signup_id = r.id and p.reversed_at is null
           ), 0),
           signed_up_at = date_trunc('month', r.signed_up_at at time zone 'America/Fortaleza') at time zone 'America/Fortaleza',
           barbershop_id = null
     where r.id = v_signup_id;
    delete from public.referral_payments p where p.signup_id = v_signup_id;
    return old;
end;
$$;

create trigger barbershops_anonymize_referral
    before delete on public.barbershops
    for each row execute function public.referral_anonymize_signup();

-- Subscription charge paid by a referred barbershop (no-op for the others).
-- The last event wins: a chargeback NAVAL wins is paid again.
create function public.referral_record_payment(p_barbershop_id uuid, p_payment_id text, p_amount numeric)
returns void
language sql
security definer
set search_path = ''
as $$
    insert into public.referral_payments as p (asaas_payment_id, signup_id, amount)
    select p_payment_id, r.id, p_amount
      from public.referral_signups r
     where r.barbershop_id = p_barbershop_id
    on conflict (asaas_payment_id) do update set reversed_at = null
     where p.reversed_at is not null;
$$;

create function public.referral_reverse_payment(p_payment_id text)
returns void
language sql
security definer
set search_path = ''
as $$
    update public.referral_payments p
       set reversed_at = now()
     where p.asaas_payment_id = p_payment_id and p.reversed_at is null;
$$;

-- One row per sign-up, with what the admin panel shows. `stage`:
--   paying   -> active subscription with a payment that still counts
--   trial    -> access running, nothing paid yet (free trial or card waiting)
--   canceled -> plan canceled or account deleted
--   other    -> trial ended, overdue, pending or exempt
create function public.referral_signup_rows(p_link_id uuid default null)
returns table (
    id uuid, link_id uuid, barbershop_id uuid, name text, slug text, signed_up_at timestamptz,
    status text, plan text, stage text, paid_total numeric, last_payment_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
    select r.id, r.link_id, r.barbershop_id, b.name, b.slug, r.signed_up_at, s.status, s.plan,
           case
               when r.barbershop_id is null or s.status = 'canceled' then 'canceled'
               when s.status = 'active' and pay.last_payment_at is not null then 'paying'
               when s.status in ('trial', 'active')
                    and s.current_period_end >= (now() at time zone 'America/Fortaleza')::date then 'trial'
               else 'other'
           end,
           r.erased_paid_total + coalesce(pay.total, 0),
           pay.last_payment_at
      from public.referral_signups r
      left join public.barbershops b on b.id = r.barbershop_id
      left join public.billing_subscriptions s on s.barbershop_id = r.barbershop_id
      left join lateral (
          select sum(p.amount) as total, max(p.paid_at) as last_payment_at
            from public.referral_payments p
           where p.signup_id = r.id and p.reversed_at is null
      ) pay on true
     where p_link_id is null or r.link_id = p_link_id;
$$;

-- jsonb results: the API row limit must not cut the totals.
create function public.referral_links_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]')
      from (
          select l.id, l.code, l.name, l.active, l.created_at,
                 count(r.id) as signups,
                 count(r.id) filter (where r.stage = 'trial') as trial,
                 count(r.id) filter (where r.stage = 'paying') as paying,
                 count(r.id) filter (where r.stage = 'canceled') as canceled,
                 count(r.id) filter (where r.stage = 'other') as other,
                 coalesce(sum(r.paid_total), 0)::text as paid_total
            from public.referral_links l
            left join public.referral_signup_rows() r on r.link_id = l.id
           group by l.id
      ) t;
$$;

create function public.referral_link_signups(p_link_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(jsonb_agg(to_jsonb(t) order by t.signed_up_at desc), '[]')
      from (
          select r.id, r.barbershop_id, r.name, r.slug, r.signed_up_at, r.status, r.plan, r.stage,
                 r.paid_total::text as paid_total, r.last_payment_at
            from public.referral_signup_rows(p_link_id) r
      ) t;
$$;

revoke all on function public.referral_register_signup() from public, anon, authenticated;
revoke all on function public.referral_anonymize_signup() from public, anon, authenticated;
revoke all on function public.referral_record_payment(uuid, text, numeric) from public, anon, authenticated;
revoke all on function public.referral_reverse_payment(text) from public, anon, authenticated;
revoke all on function public.referral_signup_rows(uuid) from public, anon, authenticated;
revoke all on function public.referral_links_summary() from public, anon, authenticated;
revoke all on function public.referral_link_signups(uuid) from public, anon, authenticated;
grant execute on function public.referral_record_payment(uuid, text, numeric) to service_role;
grant execute on function public.referral_reverse_payment(text) to service_role;
grant execute on function public.referral_links_summary() to service_role;
grant execute on function public.referral_link_signups(uuid) to service_role;

-- The owner's data export (LGPD art. 18) also says where the sign-up came
-- from. Same function as 202612170001 plus the 'referral' key.
create or replace function public.account_export()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
    v_user_id uuid := (select auth.uid());
    v_profile_id uuid;
    v_result jsonb;
begin
    if v_user_id is null then
        raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
    end if;

    select b.id into v_profile_id from public.barbershops b where b.user_id = v_user_id;

    select jsonb_build_object(
        'exported_at', now(),
        'account', (select jsonb_build_object('id', u.id, 'email', u.email) from auth.users u where u.id = v_user_id),
        'barbershop', (select to_jsonb(b) from public.barbershops b where b.id = v_profile_id),
        'subscription', (
            select jsonb_build_object('status', s.status, 'billing_type', s.billing_type,
                                      'current_period_end', s.current_period_end, 'canceled_at', s.canceled_at)
              from public.billing_subscriptions s where s.barbershop_id = v_profile_id
        ),
        -- Which referral link the sign-up came from (never the link's internal name).
        'referral', (
            select jsonb_build_object('code', l.code, 'signed_up_at', r.signed_up_at)
              from public.referral_signups r
              join public.referral_links l on l.id = r.link_id
             where r.barbershop_id = v_profile_id
        ),
        'services', (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]') from public.services t where t.profile_id = v_profile_id),
        'working_hours', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.barbershop_working_hours t where t.profile_id = v_profile_id),
        'schedule_blocks', (select coalesce(jsonb_agg(to_jsonb(t) order by t.starts_at), '[]') from public.schedule_blocks t where t.profile_id = v_profile_id),
        'customers', (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]') from public.customers t where t.profile_id = v_profile_id),
        'appointments', (select coalesce(jsonb_agg(to_jsonb(t) order by t.starts_at), '[]') from public.appointments t where t.profile_id = v_profile_id),
        'customer_reminders', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.customer_reminders t where t.profile_id = v_profile_id),
        'customer_opt_out_events', (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at), '[]') from public.customer_opt_out_events t where t.profile_id = v_profile_id),
        'payments', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.payments t where t.profile_id = v_profile_id),
        'payment_refunds', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.payment_refunds t where t.profile_id = v_profile_id),
        'expense_categories', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.expense_categories t where t.profile_id = v_profile_id),
        'expenses', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.expenses t where t.profile_id = v_profile_id),
        'products', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.products t where t.profile_id = v_profile_id),
        'inventory_movements', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.inventory_movements t where t.profile_id = v_profile_id),
        'sales', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.sales t where t.profile_id = v_profile_id),
        'sale_items', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.sale_items t where t.profile_id = v_profile_id),
        'booking_page', (select jsonb_build_object('accent', t.accent, 'welcome_message', t.welcome_message, 'updated_at', t.updated_at)
                           from public.booking_page_settings t where t.profile_id = v_profile_id),
        -- The photos themselves (JPEG in base64), so the owner can take them away.
        'booking_page_images', (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'updated_at', t.updated_at, 'jpeg_base64', replace(encode(t.image, 'base64'), E'\n', '')) order by t.kind), '[]')
                                  from public.booking_page_images t where t.profile_id = v_profile_id),
        -- Push devices: address and browser, without the encryption keys.
        'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', t.endpoint, 'user_agent', t.user_agent, 'created_at', t.created_at) order by t.created_at), '[]')
                           from public.push_subscriptions t where t.profile_id = v_profile_id and t.user_id = v_user_id)
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.account_export() from public, anon, authenticated;
grant execute on function public.account_export() to authenticated;
