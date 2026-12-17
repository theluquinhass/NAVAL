-- Personalization of the public booking page: accent colour, welcome message,
-- cover photo (also the link preview on WhatsApp) and logo.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
--   * The photos live in the database: one small JPEG per barbershop and kind
--     (300 KB at most), so RLS and the account deletion cascade cover them.
--   * Customers and link-preview bots never read the tables. They use the two
--     get_public_booking_* functions, which answer nothing for a barbershop
--     without access (no active subscription).

create or replace function public.booking_page_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    -- The public URL of a photo carries this instant: it must always change.
    new.updated_at := pg_catalog.clock_timestamp();
    return new;
end;
$function$;

revoke all on function public.booking_page_touch() from public, anon, authenticated;

create table if not exists public.booking_page_settings (
    profile_id uuid primary key references public.barbershops(id) on delete cascade,
    accent text,
    welcome_message text,
    updated_at timestamptz not null default now(),
    constraint booking_page_settings_accent_check
        check (accent is null or accent in ('blue', 'green', 'red', 'purple', 'graphite')),
    constraint booking_page_settings_welcome_check
        check (welcome_message is null or (length(btrim(welcome_message)) > 0 and length(welcome_message) <= 160))
);

comment on table public.booking_page_settings is
'Cor e mensagem da página pública de agendamento. accent nulo = cor padrão do NAVAL.';

alter table public.booking_page_settings enable row level security;

revoke all on table public.booking_page_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.booking_page_settings to authenticated;

drop policy if exists "Owners can manage their booking page" on public.booking_page_settings;
create policy "Owners can manage their booking page"
    on public.booking_page_settings for all to authenticated
    using (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ));

-- Same rule as the other panel tables (202611300001).
drop policy if exists "Subscription required for panel data" on public.booking_page_settings;
create policy "Subscription required for panel data" on public.booking_page_settings
    as restrictive
    for all
    to authenticated
    using ((select public.billing_caller_has_access()))
    with check ((select public.billing_caller_has_access()));

drop trigger if exists booking_page_settings_touch on public.booking_page_settings;
create trigger booking_page_settings_touch
    before insert or update on public.booking_page_settings
    for each row execute function public.booking_page_touch();

create table if not exists public.booking_page_images (
    profile_id uuid not null references public.barbershops(id) on delete cascade,
    kind text not null,
    image bytea not null,
    updated_at timestamptz not null default now(),
    primary key (profile_id, kind),
    constraint booking_page_images_kind_check check (kind in ('cover', 'logo')),
    constraint booking_page_images_size_check check (octet_length(image) between 4 and 307200),
    constraint booking_page_images_jpeg_check check (substring(image from 1 for 3) = '\xffd8ff'::bytea)
);

comment on table public.booking_page_images is
'Fotos da página pública de agendamento (JPEG). cover também é a prévia do link no WhatsApp.';

alter table public.booking_page_images enable row level security;

revoke all on table public.booking_page_images from public, anon, authenticated;
grant select, insert, update, delete on table public.booking_page_images to authenticated;

drop policy if exists "Owners can manage their booking page" on public.booking_page_images;
create policy "Owners can manage their booking page"
    on public.booking_page_images for all to authenticated
    using (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ));

-- Same rule as the other panel tables (202611300001).
drop policy if exists "Subscription required for panel data" on public.booking_page_images;
create policy "Subscription required for panel data" on public.booking_page_images
    as restrictive
    for all
    to authenticated
    using ((select public.billing_caller_has_access()))
    with check ((select public.billing_caller_has_access()));

drop trigger if exists booking_page_images_touch on public.booking_page_images;
create trigger booking_page_images_touch
    before insert or update on public.booking_page_images
    for each row execute function public.booking_page_touch();

-- Admin panel: removes an improper photo (adminStore.js, documented exception).
-- It sees which photos exist, never their content. The platform may grant
-- everything to service_role by default, so start from nothing.
revoke all on table public.booking_page_settings, public.booking_page_images from service_role;
grant select (profile_id, kind, updated_at), delete on table public.booking_page_images to service_role;

create or replace function public.get_public_booking_page(p_slug text)
returns table (accent text, welcome_message text, cover_version bigint, logo_version bigint)
language sql
stable
security definer
set search_path = ''
as $function$
    select s.accent,
           s.welcome_message,
           (select pg_catalog.floor(extract(epoch from i.updated_at) * 1000)::bigint
              from public.booking_page_images i where i.profile_id = b.id and i.kind = 'cover'),
           (select pg_catalog.floor(extract(epoch from i.updated_at) * 1000)::bigint
              from public.booking_page_images i where i.profile_id = b.id and i.kind = 'logo')
      from public.barbershops b
      left join public.booking_page_settings s on s.profile_id = b.id
     where b.slug = p_slug
       and public.billing_has_access(b.id)
     limit 1;
$function$;

revoke all on function public.get_public_booking_page(text) from public;
grant execute on function public.get_public_booking_page(text) to anon, authenticated;

-- The JPEG in base64, or null (no photo, unknown slug or no access).
create or replace function public.get_public_booking_image(p_slug text, p_kind text)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
    select pg_catalog.encode(i.image, 'base64')
      from public.barbershops b
      join public.booking_page_images i on i.profile_id = b.id and i.kind = p_kind
     where b.slug = p_slug
       and public.billing_has_access(b.id)
     limit 1;
$function$;

revoke all on function public.get_public_booking_image(text, text) from public;
grant execute on function public.get_public_booking_image(text, text) to anon, authenticated;

-- The owner's data export (LGPD art. 18): same function as 202612150001 plus
-- the 'booking_page' and 'booking_page_images' keys.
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
