-- RLS integration tests for NAVAL. Runs against a local throwaway PostgreSQL
-- with all repository migrations applied. No production data is touched.
\set ON_ERROR_STOP on

begin;

create schema if not exists rls_test;
grant usage on schema rls_test to anon, authenticated;

create table rls_test.ctx (test_date date primary key);
insert into rls_test.ctx values (current_date + 5);
grant select on rls_test.ctx to anon, authenticated;

create or replace function rls_test.actor(p_user uuid)
returns void language sql as $$
    select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true)
$$;

create or replace function rls_test.expect_visible(
    p_label text, p_table regclass, p_user uuid, p_expected bigint
)
returns void language plpgsql as $$
declare
    v_count bigint;
begin
    perform rls_test.actor(p_user);
    execute format('select count(*) from %s', p_table::text) into v_count;
    if v_count <> p_expected then
        raise exception 'FALHOU %: esperava % linha(s), vi %', p_label, p_expected, v_count;
    end if;
    raise notice 'OK % (%)', p_label, v_count;
end;
$$;

create or replace function rls_test.expect_blocked(
    p_label text, p_sql text, p_user uuid, p_expected_state text default '42501'
)
returns void language plpgsql as $$
declare
    v_blocked boolean := false;
    v_state text;
    v_message text;
begin
    perform rls_test.actor(p_user);
    begin
        execute p_sql;
    exception when others then
        v_blocked := true;
        v_state := sqlstate;
        v_message := sqlerrm;
    end;
    if not v_blocked then
        raise exception 'FALHOU %: operação permitida', p_label;
    end if;
    if p_expected_state <> 'ANY' and v_state <> p_expected_state then
        raise exception 'FALHOU %: esperava SQLSTATE %, vi % (%)', p_label, p_expected_state, v_state, v_message;
    end if;
    raise notice 'OK % (bloqueado: %)', p_label, v_state;
end;
$$;

create or replace function rls_test.expect_untouched(
    p_label text, p_sql text, p_user uuid
)
returns void language plpgsql as $$
declare
    v_affected bigint;
begin
    perform rls_test.actor(p_user);
    execute p_sql;
    get diagnostics v_affected = row_count;
    if v_affected <> 0 then
        raise exception 'FALHOU %: afetou % linha(s), esperava 0', p_label, v_affected;
    end if;
    raise notice 'OK % (0 linhas)', p_label;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fabricated data (superuser creates rows in both tenants).
-- ---------------------------------------------------------------------------

insert into auth.users (id, email) values
    ('11111111-1111-4111-8111-111111111111', 'owner-a@example.test'),
    ('22222222-2222-4222-8222-222222222222', 'owner-b@example.test');

insert into public.barbershops
    (id, user_id, barber_name, name, slug, phone, sells_products)
values
    ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
     'Ana', 'Naval A', 'naval-a', '+55 85 99999-1234', true),
    ('bbbbbbbb-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
     'Bruno', 'Naval B', 'naval-b', '+55 85 98888-4321', true);

insert into public.services (id, profile_id, name, price, duration) values
    ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Corte A', 50, 30),
    ('cccccccc-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Corte B', 60, 30),
    ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'Extra A', 70, 30);

insert into public.barbershop_working_hours
    (profile_id, day_of_week, period_index, opens_at, closes_at)
select p.id, d.day_of_week, 0, '08:00'::time, '18:00'::time
  from public.barbershops p
 cross join generate_series(0, 6) as d(day_of_week);

insert into public.customers (id, profile_id, name, phone) values
    ('eeeeeeee-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Cliente A', '+55 85 99999-1234'),
    ('eeeeeeee-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Cliente B', '+55 85 98888-4321');

insert into public.appointments
    (id, profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
select 'ffffffff-0000-4000-8000-000000000001'::uuid,
       'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
       'cccccccc-0000-4000-8000-000000000001'::uuid,
       'Cliente A', '+55 85 99999-1234',
       (c.test_date + time '13:00') at time zone 'America/Fortaleza',
       (c.test_date + time '13:30') at time zone 'America/Fortaleza',
       'confirmed'
  from rls_test.ctx c
union all
select 'ffffffff-0000-4000-8000-000000000002'::uuid,
       'bbbbbbbb-0000-4000-8000-000000000002'::uuid,
       'cccccccc-0000-4000-8000-000000000002'::uuid,
       'Cliente B', '+55 85 98888-4321',
       (c.test_date + time '14:00') at time zone 'America/Fortaleza',
       (c.test_date + time '14:30') at time zone 'America/Fortaleza',
       'confirmed'
  from rls_test.ctx c;

insert into public.expense_categories (id, profile_id, name) values
    ('99999999-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Material A'),
    ('99999999-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Material B');

insert into public.expenses
    (id, profile_id, category_id, description, amount, spent_at, source_type)
values
    ('88888888-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
     '99999999-0000-4000-8000-000000000001', 'Papelaria A', 20, now(), 'manual'),
    ('88888888-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
     '99999999-0000-4000-8000-000000000002', 'Papelaria B', 30, now(), 'manual');

insert into public.payments
    (id, profile_id, appointment_id, amount, paid_at, method, source_type)
values
    ('77777777-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
     'ffffffff-0000-4000-8000-000000000001', 100, now(), 'pix', 'manual'),
    ('77777777-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
     'ffffffff-0000-4000-8000-000000000002', 200, now(), 'pix', 'manual');

insert into public.payment_refunds
    (id, profile_id, payment_id, amount, refunded_at, reason)
values
    ('66666666-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
     '77777777-0000-4000-8000-000000000001', 10, now(), 'cancelamento A'),
    ('66666666-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
     '77777777-0000-4000-8000-000000000002', 20, now(), 'cancelamento B');

insert into public.products (id, profile_id, name, price, cost, sku) values
    ('dddddddd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Shampoo A', 50, 20, 'A-1'),
    ('dddddddd-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Shampoo B', 60, 25, 'B-1');

insert into public.sales
    (id, profile_id, created_by, sold_at, payment_method, total_amount)
values
    ('55555555-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
     '11111111-1111-4111-8111-111111111111', now(), 'pix', 100),
    ('55555555-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
     '22222222-2222-4222-8222-222222222222', now(), 'pix', 120);

insert into public.sale_items (profile_id, sale_id, product_id, quantity, unit_price, unit_cost) values
    ('aaaaaaaa-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000001',
     'dddddddd-0000-4000-8000-000000000001', 2, 50, 20),
    ('bbbbbbbb-0000-4000-8000-000000000002', '55555555-0000-4000-8000-000000000002',
     'dddddddd-0000-4000-8000-000000000002', 2, 60, 25);

insert into public.inventory_movements
    (id, profile_id, product_id, movement_type, direction, quantity, reason, created_by)
values
    ('44444444-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
     'dddddddd-0000-4000-8000-000000000001', 'entry', 1, 10, 'entrada A', '11111111-1111-4111-8111-111111111111'),
    ('44444444-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002',
     'dddddddd-0000-4000-8000-000000000002', 'entry', 1, 10, 'entrada B', '22222222-2222-4222-8222-222222222222');

-- Billing: new barbershops start on a 30-day free trial (trigger), counting
-- the sign-up day: access through sign-up day + 29 in Fortaleza
-- (202612080003). A pays, B does not.
do $$
declare
    v_trials bigint;
    v_last_free_day constant date := (now() at time zone 'America/Fortaleza')::date + 29;
begin
    select count(*) into v_trials from public.billing_subscriptions
     where status = 'trial' and current_period_end = v_last_free_day;
    if v_trials <> 2 then raise exception 'FALHOU teste grátis ao criar barbearia: %', v_trials; end if;
    if not public.billing_has_access('aaaaaaaa-0000-4000-8000-000000000001') then
        raise exception 'FALHOU barbearia nova em teste grátis sem acesso';
    end if;
    raise notice 'OK barbearia nova nasce em teste grátis de 30 dias com acesso (%)', v_trials;
end $$;

update public.billing_subscriptions
   set status = 'active', asaas_subscription_id = 'sub_a', current_period_end = current_date + 20
 where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- Tenant data is behind the subscription (RESTRICTIVE policies), so B starts
-- exempt for the isolation tests below; the billing section blocks it again.
update public.billing_subscriptions
   set status = 'exempt'
 where barbershop_id = 'bbbbbbbb-0000-4000-8000-000000000002';

-- ---------------------------------------------------------------------------
-- SELECT policies: each tenant sees only its own rows; anon sees none except
-- the explicit public policies (services and working hours).
-- ---------------------------------------------------------------------------

set local role authenticated;

select rls_test.expect_visible('barbershops / A', 'public.barbershops', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('barbershops / B', 'public.barbershops', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('services / A', 'public.services', '11111111-1111-4111-8111-111111111111', 2);
select rls_test.expect_visible('services / B', 'public.services', '22222222-2222-4222-8222-222222222222', 1);
-- Public read policy also covers authenticated users: working hours are
-- intentionally visible to every caller for the booking page.
select rls_test.expect_visible('working hours / A (public)', 'public.barbershop_working_hours', '11111111-1111-4111-8111-111111111111', 14);
select rls_test.expect_visible('working hours / B (public)', 'public.barbershop_working_hours', '22222222-2222-4222-8222-222222222222', 14);
select rls_test.expect_visible('customers / A', 'public.customers', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('customers / B', 'public.customers', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('appointments / A', 'public.appointments', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('appointments / B', 'public.appointments', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('expense categories / A', 'public.expense_categories', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('expense categories / B', 'public.expense_categories', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('expenses / A', 'public.expenses', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('expenses / B', 'public.expenses', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('payments / A', 'public.payments', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('payments / B', 'public.payments', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('refunds / A', 'public.payment_refunds', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('refunds / B', 'public.payment_refunds', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('products / A', 'public.products', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('products / B', 'public.products', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('sales / A', 'public.sales', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('sales / B', 'public.sales', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('sale items / A', 'public.sale_items', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('sale items / B', 'public.sale_items', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('movements / A', 'public.inventory_movements', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('movements / B', 'public.inventory_movements', '22222222-2222-4222-8222-222222222222', 1);

-- ---------------------------------------------------------------------------
-- INSERT policies with check: a client cannot attribute a row to another shop.
-- ---------------------------------------------------------------------------

select rls_test.expect_blocked(
    'barbershops insert / user_id spoofed',
    $$insert into public.barbershops (user_id, barber_name, name, slug, phone)
      values ('22222222-2222-4222-8222-222222222222', 'X', 'X', 'spoof-x', '99999999999')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'services insert / other tenant',
    $$insert into public.services (profile_id, name, price, duration)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Invasor', 10, 30)$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'working hours insert / other tenant',
    $$insert into public.barbershop_working_hours (profile_id, day_of_week, opens_at, closes_at)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 2, '08:00', '12:00')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'customers insert / other tenant',
    $$insert into public.customers (profile_id, name, phone)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Invasor', '+55 85 97777-1234')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'appointments insert / other tenant',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      values ('bbbbbbbb-0000-4000-8000-000000000002',
              'cccccccc-0000-4000-8000-000000000002', 'Invasor', '+55 85 96666-1234',
              '2030-06-11T13:00:00Z', '2030-06-11T13:30:00Z', 'confirmed')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'expense categories insert / other tenant',
    $$insert into public.expense_categories (profile_id, name)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Invasor')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'expenses insert / other tenant',
    $$insert into public.expenses (profile_id, description, amount, spent_at)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Invasor', 10, now())$$,
    '11111111-1111-4111-8111-111111111111', '42501');

select rls_test.expect_blocked(
    'payments insert / other tenant',
    $$insert into public.payments (profile_id, amount, paid_at, method)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 10, now(), 'pix')$$,
    '11111111-1111-4111-8111-111111111111', '42501');

-- The BEFORE trigger reads payments under RLS, so actor A cannot even see
-- payment B; the insert is rejected (23503) before the refunds WITH CHECK.
-- This is defense in depth, not a gap in the refunds policy.
select rls_test.expect_blocked(
    'refunds insert / other tenant (RLS no trigger)',
    $$insert into public.payment_refunds (profile_id, payment_id, amount, refunded_at, reason)
      values ('bbbbbbbb-0000-4000-8000-000000000002',
              '77777777-0000-4000-8000-000000000002', 5, now(), 'invasor')$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

do $$
declare v_before bigint; v_after bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    select count(*) into v_before from public.payment_refunds;
    insert into public.payment_refunds (profile_id, payment_id, amount, refunded_at, reason)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              '77777777-0000-4000-8000-000000000001', 5, now(), 'estorno próprio');
    select count(*) into v_after from public.payment_refunds;
    if v_after <> v_before + 1 then
        raise exception 'FALHOU estorno próprio: % -> %', v_before, v_after;
    end if;
    raise notice 'OK estorno próprio permitido (RLS WITH CHECK)';
end $$;

-- ---------------------------------------------------------------------------
-- UPDATE/DELETE policies: cross-tenant writes silently affect zero rows.
-- ---------------------------------------------------------------------------

select rls_test.expect_untouched(
    'barbershops update / other tenant',
    $$update public.barbershops set name = 'Hackeado' where id = 'bbbbbbbb-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'services update / other tenant',
    $$update public.services set name = 'Hackeado' where id = 'cccccccc-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'services delete / other tenant',
    $$delete from public.services where id = 'cccccccc-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'working hours update / other tenant',
    $$update public.barbershop_working_hours set opens_at = '00:01'
       where profile_id = 'bbbbbbbb-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'customers update / other tenant',
    $$update public.customers set name = 'Hackeado' where id = 'eeeeeeee-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'appointments update / other tenant',
    $$update public.appointments set status = 'cancelled' where id = 'ffffffff-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'expense categories update / other tenant',
    $$update public.expense_categories set name = 'Hackeado' where id = '99999999-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'expense categories delete / other tenant',
    $$delete from public.expense_categories where id = '99999999-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'expenses update / other tenant',
    $$update public.expenses set amount = 1 where id = '88888888-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

-- Own rows can be updated (positive control).
do $$
declare v_affected bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.services set name = 'Corte A editado'
     where id = 'cccccccc-0000-4000-8000-000000000001';
    get diagnostics v_affected = row_count;
    if v_affected <> 1 then
        raise exception 'FALHOU update próprio: afetou % linha(s)', v_affected;
    end if;
    raise notice 'OK update próprio (1 linha)';
end $$;

-- no_show: own tenant can mark and restore; unknown statuses are rejected.
do $$
declare v_affected bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.appointments set status = 'no_show'
     where id = 'ffffffff-0000-4000-8000-000000000001';
    get diagnostics v_affected = row_count;
    if v_affected <> 1 then
        raise exception 'FALHOU marcar falta própria: afetou % linha(s)', v_affected;
    end if;
    update public.appointments set status = 'confirmed'
     where id = 'ffffffff-0000-4000-8000-000000000001';
    raise notice 'OK falta própria marcada e desfeita';
end $$;

select rls_test.expect_untouched(
    'appointments no_show / other tenant',
    $$update public.appointments set status = 'no_show' where id = 'ffffffff-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'appointments status inválido',
    $$update public.appointments set status = 'faltou' where id = 'ffffffff-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111', '23514');

-- Append-only finance tables: no UPDATE/DELETE grants even for own tenant.
select rls_test.expect_blocked(
    'payments update / own tenant (append-only)',
    $$update public.payments set amount = 1 where id = '77777777-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'payments delete / own tenant (append-only)',
    $$delete from public.payments where id = '77777777-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'refunds update / own tenant (append-only)',
    $$update public.payment_refunds set amount = 1 where id = '66666666-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111');

-- Writes to stock/sales tables are RPC-only, never direct table grants.
select rls_test.expect_blocked(
    'products direct insert',
    $$insert into public.products (profile_id, name, price)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'Invasor', 10)$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'sales direct insert',
    $$insert into public.sales (profile_id, sold_at, payment_method, total_amount)
      values ('aaaaaaaa-0000-4000-8000-000000000001', now(), 'pix', 10)$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'inventory movements direct insert',
    $$insert into public.inventory_movements
        (profile_id, product_id, movement_type, direction, quantity, reason)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              'dddddddd-0000-4000-8000-000000000001', 'adjustment', 1, 1, 'invasor')$$,
    '11111111-1111-4111-8111-111111111111');

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER RPCs derive the tenant from auth.uid(), never from arguments.
-- ---------------------------------------------------------------------------

select rls_test.actor('11111111-1111-4111-8111-111111111111');
do $$
declare v_count bigint;
begin
    select count(*) into v_count from public.products_list_catalog();
    if v_count <> 1 then raise exception 'FALHOU products_list_catalog: %, esperava 1', v_count; end if;
    raise notice 'OK products_list_catalog isolado (%)', v_count;
end $$;

select rls_test.expect_blocked(
    'products_create_sale / other tenant product',
    $$select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000002', 'quantity', 1)),
        'pix', now(), null, null)$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

select rls_test.expect_blocked(
    'products_record_movement / other tenant product',
    $$select public.products_record_movement(
        'dddddddd-0000-4000-8000-000000000002', 'entry', 1, 1::smallint, 'compra', null::text)$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

select rls_test.expect_blocked(
    'products_refund_sale / other tenant sale',
    $$select public.products_refund_sale(
        '55555555-0000-4000-8000-000000000002', now(), 'invasor')$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

select rls_test.expect_blocked(
    'finance_period_totals / other tenant',
    $$select public.finance_period_totals(
        'bbbbbbbb-0000-4000-8000-000000000002', now() - interval '1 day', now() + interval '1 day')$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

select rls_test.expect_blocked(
    'products_finance_period_totals / other tenant',
    $$select public.products_finance_period_totals(
        'bbbbbbbb-0000-4000-8000-000000000002', now() - interval '1 day', now() + interval '1 day')$$,
    '11111111-1111-4111-8111-111111111111', 'ANY');

-- Idempotent replay returns the original sale instead of a uniqueness error.
select rls_test.actor('11111111-1111-4111-8111-111111111111');
do $$
declare v_first jsonb; v_second jsonb; v_key uuid := gen_random_uuid();
begin
    select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000001', 'quantity', 1)),
        'pix', now(), v_key::text, null) into v_first;
    select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000001', 'quantity', 1)),
        'pix', now(), v_key::text, null) into v_second;
    if (v_first -> 'sale' ->> 'id') is distinct from (v_second -> 'sale' ->> 'id') then
        raise exception 'FALHOU replay de idempotência: % != %', v_first, v_second;
    end if;
    raise notice 'OK replay de idempotência (%)', v_first -> 'sale' ->> 'id';
end $$;

-- The owner returns their own sale: refund recorded and stock restored.
select rls_test.actor('11111111-1111-4111-8111-111111111111');
do $$
declare v_sale jsonb; v_refund jsonb; v_failed boolean := false;
begin
    select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000001', 'quantity', 2)),
        'pix', now(), gen_random_uuid()::text, null) into v_sale;
    select public.products_refund_sale(
        (v_sale -> 'sale' ->> 'id')::uuid, now(), 'cliente devolveu') into v_refund;
    if (v_refund ->> 'restoredQuantity')::integer <> 2
       or (v_refund ->> 'financiallyRefunded')::boolean is not true
       or v_refund -> 'sale' ->> 'status' <> 'refunded' then
        raise exception 'FALHOU devolução de venda própria: %', v_refund;
    end if;
    begin
        perform public.products_refund_sale(
            (v_sale -> 'sale' ->> 'id')::uuid, now(), 'de novo');
    exception when others then
        v_failed := sqlerrm = 'SALE_ALREADY_RETURNED';
    end;
    if not v_failed then
        raise exception 'FALHOU devolução repetida não foi recusada';
    end if;
    raise notice 'OK dono devolve a própria venda e não devolve duas vezes';
end $$;

-- Movements carry the date they happened (sale or refund date), not the
-- insert time, so the list pages in the order the owner entered.
select rls_test.actor('11111111-1111-4111-8111-111111111111');
do $$
declare v_sale jsonb; v_sold_at timestamptz := date_trunc('minute', now() - interval '10 days');
        v_refunded_at timestamptz := date_trunc('minute', now() - interval '2 days'); v_count bigint;
begin
    select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000001', 'quantity', 1)),
        'pix', v_sold_at, gen_random_uuid()::text, null) into v_sale;
    select count(*) into v_count from public.inventory_movements
     where sale_id = (v_sale -> 'sale' ->> 'id')::uuid and movement_type = 'sale' and occurred_at = v_sold_at;
    if v_count <> 1 then raise exception 'FALHOU baixa de venda retroativa sem a data da venda'; end if;

    perform public.products_refund_sale((v_sale -> 'sale' ->> 'id')::uuid, v_refunded_at, 'troca');
    select count(*) into v_count from public.inventory_movements
     where sale_id = (v_sale -> 'sale' ->> 'id')::uuid and movement_type = 'return' and occurred_at = v_refunded_at;
    if v_count <> 1 then raise exception 'FALHOU devolução sem a data da devolução'; end if;

    select count(*) into v_count from public.inventory_movements
     where id = '44444444-0000-4000-8000-000000000001' and occurred_at = created_at;
    if v_count <> 1 then raise exception 'FALHOU entrada sem venda não usa a data de criação'; end if;
    raise notice 'OK movimentações guardam a data em que aconteceram';
end $$;

-- A stock entry creates a linked expense; account_delete must still erase it.
do $$
declare v_movement public.inventory_movements;
begin
    v_movement := public.products_record_movement(
        'dddddddd-0000-4000-8000-000000000001', 'entry', 3, 1::smallint, 'compra', null::text);
    if not exists (select 1 from public.expenses where inventory_movement_id = v_movement.id) then
        raise exception 'FALHOU entrada de estoque sem despesa vinculada';
    end if;
    raise notice 'OK entrada de estoque gera despesa vinculada';
end $$;

-- Stock movements: a retry with the same key does not add stock or expense twice (202612280001).
do $$
declare
    v_product uuid := 'dddddddd-0000-4000-8000-000000000001';
    v_key text := '99999999-0000-4000-8000-000000000001';
    v_first public.inventory_movements;
    v_second public.inventory_movements;
    v_before integer;
    v_after integer;
    v_expenses integer;
begin
    select coalesce(sum(direction * quantity), 0) into v_before from public.inventory_movements where product_id = v_product;

    v_first := public.products_record_movement(v_product, 'entry', 4, null::smallint, null, 'NF 1', v_key);
    v_second := public.products_record_movement(v_product, 'entry', 4, null::smallint, null, ' NF 1 ', v_key);

    select coalesce(sum(direction * quantity), 0) into v_after from public.inventory_movements where product_id = v_product;
    select count(*) into v_expenses from public.expenses where inventory_movement_id = v_first.id;
    if v_first.id <> v_second.id or v_after <> v_before + 4 or v_expenses <> 1 then
        raise exception 'FALHOU repetição da entrada: estoque % -> %, despesas %', v_before, v_after, v_expenses;
    end if;

    -- Takes the whole stock: the retry must not fail for lack of stock.
    v_first := public.products_record_movement(v_product, 'adjustment', v_after, -1::smallint, 'Perda', null, '99999999-0000-4000-8000-000000000002');
    v_second := public.products_record_movement(v_product, 'adjustment', v_after, -1::smallint, 'Perda', null, '99999999-0000-4000-8000-000000000002');
    if v_first.id <> v_second.id then raise exception 'FALHOU repetição do ajuste'; end if;
    perform public.products_record_movement(v_product, 'adjustment', v_after, 1::smallint, 'Perda desfeita', null);

    begin
        perform public.products_record_movement(v_product, 'entry', 5, null::smallint, null, 'NF 1', v_key);
        raise exception 'FALHOU chave repetida com outra quantidade foi aceita';
    exception when sqlstate '22023' then
        if sqlerrm <> 'IDEMPOTENCY_KEY_REUSED' then raise; end if;
    end;
    raise notice 'OK movimentação repetida com a mesma chave não duplica estoque nem despesa';
end $$;

-- The key is unique per barbershop: the other tenant may use the same one, and
-- never gets the movement of this one back.
do $$
declare v_other public.inventory_movements;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    v_other := public.products_record_movement(
        'dddddddd-0000-4000-8000-000000000002', 'adjustment', 1, 1::smallint, 'Contagem', null, '99999999-0000-4000-8000-000000000001');
    if v_other.profile_id <> 'bbbbbbbb-0000-4000-8000-000000000002' then
        raise exception 'FALHOU chave de outra barbearia devolveu a movimentação dela';
    end if;
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    raise notice 'OK chave de movimentação é isolada por barbearia';
end $$;

-- ---------------------------------------------------------------------------
-- Return reminders ("aviso de retorno"): status rules, isolation, append-only.
-- Fixed clock: p_now = 2026-11-29 12:00 in Fortaleza (15:00Z), interval 30.
-- ---------------------------------------------------------------------------

set local role postgres;

insert into public.customers (id, profile_id, name, phone, reminders_opt_out) values
    ('dddddddd-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Due', '(84) 91111-0001', false),
    ('dddddddd-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret OnTime', '(84) 91111-0002', false),
    ('dddddddd-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Scheduled', '(84) 91111-0003', false),
    ('dddddddd-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Cancelled', '(84) 91111-0004', false),
    ('dddddddd-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret NoShow', '(84) 91111-0005', false),
    ('dddddddd-0000-4000-8000-000000000006', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Midnight', '(84) 91111-0006', false),
    ('dddddddd-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Notified', '(84) 91111-0007', false),
    ('dddddddd-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Renotify', '(84) 91111-0008', false),
    ('dddddddd-0000-4000-8000-000000000009', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret OptOut', '(84) 91111-0009', true),
    ('dddddddd-0000-4000-8000-000000000010', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret TodayPast', '(84) 91111-0010', false),
    ('dddddddd-0000-4000-8000-000000000011', 'aaaaaaaa-0000-4000-8000-000000000001', 'Ret Manual', '(84) 91111-0011', false);

-- The attach trigger links each appointment to the customer by phone.
insert into public.appointments
    (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
values
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Due', '(84) 91111-0001', '2026-10-30T13:00:00Z', '2026-10-30T13:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret OnTime', '(84) 91111-0002', '2026-10-31T13:00:00Z', '2026-10-31T13:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Scheduled', '(84) 91111-0003', '2026-09-30T13:00:00Z', '2026-09-30T13:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Scheduled', '(84) 91111-0003', '2026-11-30T13:00:00Z', '2026-11-30T13:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Cancelled', '(84) 91111-0004', '2026-10-01T14:00:00Z', '2026-10-01T14:30:00Z', 'cancelled'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Cancelled', '(84) 91111-0004', '2026-12-01T14:00:00Z', '2026-12-01T14:30:00Z', 'cancelled'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret NoShow', '(84) 91111-0005', '2026-10-10T14:00:00Z', '2026-10-10T14:30:00Z', 'no_show'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Midnight', '(84) 91111-0006', '2026-10-31T02:30:00Z', '2026-10-31T03:00:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Notified', '(84) 91111-0007', '2026-09-01T13:00:00Z', '2026-09-01T13:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret Renotify', '(84) 91111-0008', '2026-09-01T14:00:00Z', '2026-09-01T14:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret OptOut', '(84) 91111-0009', '2026-09-01T15:00:00Z', '2026-09-01T15:30:00Z', 'confirmed'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Ret TodayPast', '(84) 91111-0010', '2026-11-29T11:00:00Z', '2026-11-29T11:30:00Z', 'confirmed');

insert into public.customer_reminders
    (profile_id, customer_id, sent_by, message, idempotency_key, created_at)
values
    ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000007',
     '11111111-1111-4111-8111-111111111111', 'Oi!', '77777777-0000-4000-8000-000000000001', '2026-11-23T15:00:00Z'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000008',
     '11111111-1111-4111-8111-111111111111', 'Oi!', '77777777-0000-4000-8000-000000000002', '2026-11-22T15:00:00Z');

set local role authenticated;

do $$
declare
    v_statuses text;
    v_due text;
    v_due_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');

    select string_agg(name || '=' || return_status, ', ' order by name)
      into v_statuses
      from public.customer_return_statuses('Ret ', false, null, 500, 0, '2026-11-29T15:00:00Z');
    if v_statuses is distinct from
       'Ret Cancelled=no_history, Ret Due=due, Ret Manual=no_history, Ret Midnight=due, '
       || 'Ret NoShow=no_history, Ret Notified=notified, Ret OnTime=on_time, Ret OptOut=opted_out, '
       || 'Ret Renotify=due, Ret Scheduled=scheduled, Ret TodayPast=on_time' then
        raise exception 'FALHOU estados de retorno: %', v_statuses;
    end if;
    raise notice 'OK estados de retorno (30/10 due, 31/10 on_time, virada 23:30, falta/cancelado, aviso 6 vs 7 dias)';

    select string_agg(name || ':' || days_since_visit, ', ' order by ord), max(due_count)
      into v_due, v_due_count
      from (
          select name, days_since_visit, due_count, row_number() over () as ord
            from public.customer_return_statuses('Ret ', true, null, 500, 0, '2026-11-29T15:00:00Z')
      ) s;
    if v_due is distinct from 'Ret Renotify:89, Ret Due:30, Ret Midnight:30' or v_due_count <> 3 then
        raise exception 'FALHOU fila para chamar: % (total %)', v_due, v_due_count;
    end if;
    raise notice 'OK fila ordenada por atraso (total %)', v_due_count;
end $$;

-- Changing the interval recalculates the queue (29 days -> "Ret OnTime" is due).
do $$
declare v_due_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.barbershops set return_interval_days = 29
     where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    select max(due_count) into v_due_count
      from public.customer_return_statuses('Ret ', true, null, 500, 0, '2026-11-29T15:00:00Z');
    if v_due_count <> 4 then
        raise exception 'FALHOU prazo 29 dias: esperava 4 na fila, vi %', v_due_count;
    end if;
    update public.barbershops set return_interval_days = 30
     where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise notice 'OK mudança de prazo recalcula a fila';
end $$;

do $$
declare v_count bigint;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select count(*) into v_count
      from public.customer_return_statuses('Ret ', false, null, 500, 0, '2026-11-29T15:00:00Z');
    if v_count <> 0 then
        raise exception 'FALHOU isolamento de estados: dono B viu % cliente(s) de A', v_count;
    end if;
    raise notice 'OK estados de retorno isolados por negócio';
end $$;

select rls_test.expect_visible('customer_reminders / owner A', 'public.customer_reminders',
    '11111111-1111-4111-8111-111111111111', 2);
select rls_test.expect_visible('customer_reminders / owner B', 'public.customer_reminders',
    '22222222-2222-4222-8222-222222222222', 0);

do $$
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    insert into public.customer_reminders (profile_id, customer_id, sent_by, message, idempotency_key)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
            '11111111-1111-4111-8111-111111111111', 'Oi, Ret!', '77777777-0000-4000-8000-000000000003');
    raise notice 'OK dono registra aviso do próprio cliente';
end $$;

select rls_test.expect_blocked(
    'customer_reminders insert / idempotency key repetida',
    $$insert into public.customer_reminders (profile_id, customer_id, sent_by, message, idempotency_key)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
              '11111111-1111-4111-8111-111111111111', 'Oi de novo', '77777777-0000-4000-8000-000000000003')$$,
    '11111111-1111-4111-8111-111111111111', '23505');

select rls_test.expect_blocked(
    'customer_reminders insert / other tenant profile',
    $$insert into public.customer_reminders (profile_id, customer_id, sent_by, message, idempotency_key)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000002',
              '11111111-1111-4111-8111-111111111111', 'Oi', gen_random_uuid())$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'customer_reminders insert / other tenant customer',
    $$insert into public.customer_reminders (profile_id, customer_id, sent_by, message, idempotency_key)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002',
              '11111111-1111-4111-8111-111111111111', 'Oi', gen_random_uuid())$$,
    '11111111-1111-4111-8111-111111111111', '23503');

select rls_test.expect_blocked(
    'customer_reminders insert / sent_by forjado',
    $$insert into public.customer_reminders (profile_id, customer_id, sent_by, message, idempotency_key)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001',
              '22222222-2222-4222-8222-222222222222', 'Oi', gen_random_uuid())$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'customer_reminders update / append-only',
    $$update public.customer_reminders set message = 'editado'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'customer_reminders delete / append-only',
    $$delete from public.customer_reminders$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_untouched(
    'customers reminders_opt_out / other tenant',
    $$update public.customers set reminders_opt_out = true where id = 'eeeeeeee-0000-4000-8000-000000000002'$$,
    '11111111-1111-4111-8111-111111111111');

do $$
declare v_affected bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.customers set reminders_opt_out = true
     where id = 'dddddddd-0000-4000-8000-000000000001';
    get diagnostics v_affected = row_count;
    if v_affected <> 1 then
        raise exception 'FALHOU opt-out próprio: afetou % linha(s)', v_affected;
    end if;
    raise notice 'OK opt-out do próprio cliente';
end $$;

do $$
declare
    v_event record;
    v_at timestamptz;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    select opted_out, recorded_by into strict v_event
      from public.customer_opt_out_events
     where customer_id = 'dddddddd-0000-4000-8000-000000000001';
    if not v_event.opted_out or v_event.recorded_by <> '11111111-1111-4111-8111-111111111111' then
        raise exception 'FALHOU registro de recusa: %', v_event;
    end if;
    select reminders_opt_out_at into v_at from public.customers
     where id = 'dddddddd-0000-4000-8000-000000000001';
    if v_at is null then
        raise exception 'FALHOU registro de recusa: reminders_opt_out_at vazio';
    end if;
    raise notice 'OK recusa registra quem e quando';
end $$;

select rls_test.expect_visible('customer_opt_out_events / owner B', 'public.customer_opt_out_events',
    '22222222-2222-4222-8222-222222222222', 0);

select rls_test.expect_blocked(
    'customer_opt_out_events insert direto',
    $$insert into public.customer_opt_out_events (profile_id, customer_id, opted_out)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', false)$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'customer_opt_out_events delete / append-only',
    $$delete from public.customer_opt_out_events$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'customers reminders_opt_out_at forjado (sem grant de coluna)',
    $$update public.customers set reminders_opt_out_at = now() - interval '1 year'
       where id = 'dddddddd-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked(
    'barbershops return_interval_days fora de 1..365',
    $$update public.barbershops set return_interval_days = 0 where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111', '23514');

select rls_test.expect_blocked(
    'barbershops reminder_template acima de 600 caracteres',
    $$update public.barbershops set reminder_template = repeat('a', 601) where id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
    '11111111-1111-4111-8111-111111111111', '23514');

set local role anon;
select rls_test.expect_blocked(
    'anon customer_return_statuses (sem EXECUTE)',
    $$select * from public.customer_return_statuses()$$,
    null::uuid);
select rls_test.expect_blocked(
    'anon customer_reminders (sem SELECT)',
    $$select count(*) from public.customer_reminders$$,
    null::uuid);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- anon: public reads and public booking only.
-- ---------------------------------------------------------------------------

set local role anon;
select set_config('request.jwt.claim.sub', '', true);

select rls_test.expect_visible('anon services (public)', 'public.services', null::uuid, 3);
select rls_test.expect_visible('anon working hours (public)', 'public.barbershop_working_hours', null::uuid, 14);
select rls_test.expect_blocked('anon barbershops (sem SELECT)',
    $$select count(*) from public.barbershops$$, null::uuid, '42501');
do $$
begin
    if has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
       or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute') then
        raise exception 'FALHOU rls_auto_enable executável por anon/authenticated';
    end if;
    raise notice 'OK rls_auto_enable sem EXECUTE para anon/authenticated';
end $$;

select rls_test.expect_blocked('anon appointments (sem SELECT)',
    $$select count(*) from public.appointments$$, null::uuid, '42501');
select rls_test.expect_blocked('anon customers (sem SELECT)',
    $$select count(*) from public.customers$$, null::uuid, '42501');
select rls_test.expect_blocked('anon products (sem SELECT)',
    $$select count(*) from public.products$$, null::uuid, '42501');
select rls_test.expect_blocked('anon payments (sem SELECT)',
    $$select count(*) from public.payments$$, null::uuid, '42501');
select rls_test.expect_blocked('anon sales (sem SELECT)',
    $$select count(*) from public.sales$$, null::uuid, '42501');

select rls_test.expect_blocked(
    'anon products_list_catalog',
    $$select public.products_list_catalog()$$, null::uuid);

select rls_test.expect_blocked(
    'anon finance_period_totals',
    $$select public.finance_period_totals(
        'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '1 day', now() + interval '1 day')$$,
    null::uuid);

do $$
declare v_id uuid;
begin
    select id into v_id from public.get_public_barbershop('naval-b');
    if v_id is distinct from 'bbbbbbbb-0000-4000-8000-000000000002'::uuid then
        raise exception 'FALHOU get_public_barbershop: %', v_id;
    end if;
    raise notice 'OK get_public_barbershop por slug (%)', v_id;
end $$;

do $$
declare v_count bigint; v_date text;
begin
    select test_date::text into v_date from rls_test.ctx;
    select count(*) into v_count
      from public.get_public_busy_times('naval-b', v_date);
    if v_count <> 1 then raise exception 'FALHOU get_public_busy_times: %, esperava 1', v_count; end if;
    raise notice 'OK get_public_busy_times por slug (%)', v_count;
end $$;

-- Public INSERT: allowed for a valid future slot, rejected outside it.
insert into public.appointments
    (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
select 'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
       'cccccccc-0000-4000-8000-000000000001'::uuid,
       'Público', '+55 85 95555-1234',
       (c.test_date + interval '1 day' + time '13:00') at time zone 'America/Fortaleza',
       (c.test_date + interval '1 day' + time '13:30') at time zone 'America/Fortaleza',
       'confirmed'
  from rls_test.ctx c;
select 'OK anon pode criar agendamento publico' as resultado;

select rls_test.expect_blocked(
    'anon appointment insert / past date',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              'cccccccc-0000-4000-8000-000000000001', 'Público', '+55 85 94444-1234',
              '2020-01-01T13:00:00Z', '2020-01-01T13:30:00Z', 'confirmed')$$,
    null::uuid, '42501');

-- ---------------------------------------------------------------------------
-- Billing (assinatura): access rules, owner read-only, blocked public booking.
-- ---------------------------------------------------------------------------

set local role postgres;

do $$
declare
    v_b constant uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
    v_today constant date := (now() at time zone 'America/Fortaleza')::date;
    v_case record;
    v_access boolean;
begin
    for v_case in
        select * from (values
            ('pending',  null::date,        false),
            ('exempt',   null::date,        true),
            ('active',   v_today,           true),
            ('active',   v_today - 7,       true),
            ('active',   v_today - 8,       false),
            ('past_due', v_today - 7,       true),
            ('past_due', v_today - 8,       false),
            ('canceled', v_today + 1,       true),
            ('canceled', v_today,           false),
            ('trial',    v_today + 30,      true),
            ('trial',    v_today,           true),
            ('trial',    v_today - 1,       false),
            ('trial',    null::date,        false)
        ) as t(status, period_end, expected)
    loop
        update public.billing_subscriptions
           set status = v_case.status, current_period_end = v_case.period_end
         where barbershop_id = v_b;
        v_access := public.billing_has_access(v_b);
        if v_access is distinct from v_case.expected then
            raise exception 'FALHOU acesso % até %: esperava %, vi %',
                v_case.status, v_case.period_end, v_case.expected, v_access;
        end if;
    end loop;
    if public.billing_has_access('00000000-0000-4000-8000-000000000000') then
        raise exception 'FALHOU acesso sem assinatura';
    end if;
    update public.billing_subscriptions set status = 'pending', current_period_end = null where barbershop_id = v_b;
    raise notice 'OK regras de acesso da assinatura (13 casos)';
end $$;

do $$
declare
    v_b uuid := 'bbbbbbbb-0000-4000-8000-000000000002';
    v_plan text;
begin
    select plan into v_plan from public.billing_subscriptions where barbershop_id = v_b;
    if v_plan is distinct from 'monthly' then
        raise exception 'FALHOU plano padrão: %', v_plan;
    end if;
    update public.billing_subscriptions set plan = 'yearly' where barbershop_id = v_b;
    update public.billing_subscriptions set plan = 'semiannual' where barbershop_id = v_b;
    begin
        update public.billing_subscriptions set plan = 'weekly' where barbershop_id = v_b;
        raise exception 'FALHOU plano inválido aceito';
    exception when check_violation then
        null;
    end;
    update public.billing_subscriptions set plan = 'monthly' where barbershop_id = v_b;
    raise notice 'OK planos: mensal por padrão, só mensal/semestral/anual';
end $$;

set local role authenticated;

select rls_test.expect_visible('billing_subscriptions / A', 'public.billing_subscriptions', '11111111-1111-4111-8111-111111111111', 1);
select rls_test.expect_visible('billing_subscriptions / B', 'public.billing_subscriptions', '22222222-2222-4222-8222-222222222222', 1);

do $$
declare v_row record;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    select * into v_row from public.billing_owner_status();
    if v_row.status <> 'active' or not v_row.has_access or v_row.grace_ends_on <> current_date + 27
       or v_row.plan <> 'monthly' then
        raise exception 'FALHOU billing_owner_status A: %', row_to_json(v_row);
    end if;
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select * into v_row from public.billing_owner_status();
    if v_row.status <> 'pending' or v_row.has_access then
        raise exception 'FALHOU billing_owner_status B: %', row_to_json(v_row);
    end if;
    raise notice 'OK billing_owner_status mostra só a própria assinatura';
end $$;

select rls_test.expect_blocked('billing_subscriptions update / próprio',
    $$update public.billing_subscriptions set status = 'exempt'$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_blocked('billing_subscriptions update plano / próprio',
    $$update public.billing_subscriptions set plan = 'yearly'$$,
    '11111111-1111-4111-8111-111111111111', '42501');
select rls_test.expect_blocked('billing_subscriptions insert',
    $$insert into public.billing_subscriptions (barbershop_id, status)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'exempt')$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_blocked('billing_subscriptions delete / próprio',
    $$delete from public.billing_subscriptions$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_blocked('billing_events select (autenticado)',
    $$select count(*) from public.billing_events$$,
    '11111111-1111-4111-8111-111111111111', '42501');

set local role anon;

select rls_test.expect_blocked('anon billing_subscriptions',
    $$select count(*) from public.billing_subscriptions$$, null::uuid, '42501');
select rls_test.expect_blocked('anon billing_events',
    $$select count(*) from public.billing_events$$, null::uuid, '42501');
select rls_test.expect_blocked('anon billing_owner_status',
    $$select * from public.billing_owner_status()$$, null::uuid, '42501');

do $$
declare v_a boolean; v_b boolean;
begin
    select booking_enabled into v_a from public.get_public_barbershop('naval-a');
    select booking_enabled into v_b from public.get_public_barbershop('naval-b');
    if v_a is distinct from true or v_b is distinct from false then
        raise exception 'FALHOU booking_enabled: A=% B=%', v_a, v_b;
    end if;
    raise notice 'OK página pública sabe quem está bloqueado (A=% B=%)', v_a, v_b;
end $$;

select rls_test.expect_blocked(
    'anon appointment insert / barbearia sem assinatura',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'bbbbbbbb-0000-4000-8000-000000000002',
             'cccccccc-0000-4000-8000-000000000002', 'Público', '+55 85 93333-1234',
             (c.test_date + interval '2 day' + time '13:00') at time zone 'America/Fortaleza',
             (c.test_date + interval '2 day' + time '13:30') at time zone 'America/Fortaleza',
             'confirmed'
        from rls_test.ctx c$$,
    null::uuid, '42501');

-- ---------------------------------------------------------------------------
-- Paywall in the database (202611300001): B is 'pending' here, A is 'active'.
-- A blocked owner calling PostgREST directly gets nothing from tenant tables
-- and SECURITY DEFINER RPCs fail with SQLSTATE PT402 (SUBSCRIPTION_REQUIRED).
-- ---------------------------------------------------------------------------

set local role authenticated;

-- (a) Owner without access: reads return nothing...
select rls_test.expect_visible('sem assinatura: services / B', 'public.services', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: working hours / B', 'public.barbershop_working_hours', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: customers / B', 'public.customers', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: appointments / B', 'public.appointments', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: customer_reminders / B', 'public.customer_reminders', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: payments / B', 'public.payments', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: refunds / B', 'public.payment_refunds', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: expenses / B', 'public.expenses', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: expense categories / B', 'public.expense_categories', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: products / B', 'public.products', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: movements / B', 'public.inventory_movements', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: sales / B', 'public.sales', '22222222-2222-4222-8222-222222222222', 0);
select rls_test.expect_visible('sem assinatura: sale items / B', 'public.sale_items', '22222222-2222-4222-8222-222222222222', 0);

-- ...writes are rejected or affect nothing...
select rls_test.expect_blocked('sem assinatura: insert services / B',
    $$insert into public.services (profile_id, name, price, duration)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Grátis', 10, 30)$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_blocked('sem assinatura: insert expense category / B',
    $$insert into public.expense_categories (profile_id, name)
      values ('bbbbbbbb-0000-4000-8000-000000000002', 'Grátis')$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_blocked('sem assinatura: insert appointment (dono) / B',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'bbbbbbbb-0000-4000-8000-000000000002',
             'cccccccc-0000-4000-8000-000000000002', 'Grátis', '+55 85 92222-1234',
             (c.test_date + interval '3 day' + time '13:00') at time zone 'America/Fortaleza',
             (c.test_date + interval '3 day' + time '13:30') at time zone 'America/Fortaleza',
             'confirmed'
        from rls_test.ctx c$$,
    '22222222-2222-4222-8222-222222222222', '42501');
select rls_test.expect_untouched('sem assinatura: update services / B',
    $$update public.services set price = 1 where profile_id = 'bbbbbbbb-0000-4000-8000-000000000002'$$,
    '22222222-2222-4222-8222-222222222222');
select rls_test.expect_untouched('sem assinatura: delete expense categories / B',
    $$delete from public.expense_categories where profile_id = 'bbbbbbbb-0000-4000-8000-000000000002'$$,
    '22222222-2222-4222-8222-222222222222');
select rls_test.expect_blocked('sem assinatura: replace_barbershop_working_hours / B',
    $$select * from public.replace_barbershop_working_hours(
        'bbbbbbbb-0000-4000-8000-000000000002',
        '[{"day_of_week": 1, "period_index": 0, "opens_at": "08:00", "closes_at": "12:00"}]'::jsonb)$$,
    '22222222-2222-4222-8222-222222222222', '42501');

-- ...and SECURITY DEFINER RPCs refuse with PT402.
select rls_test.expect_blocked('sem assinatura: products_list_catalog / B',
    $$select * from public.products_list_catalog()$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
select rls_test.expect_blocked('sem assinatura: products_create_product / B',
    $$select public.products_create_product('Grátis', null, 10, 5, null, 0)$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
select rls_test.expect_blocked('sem assinatura: products_record_movement / B',
    $$select public.products_record_movement(
        'dddddddd-0000-4000-8000-000000000002', 'entry', 1, 1::smallint, 'compra', null::text)$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
select rls_test.expect_blocked('sem assinatura: products_create_sale / B',
    $$select public.products_create_sale(
        jsonb_build_array(jsonb_build_object(
          'productId', 'dddddddd-0000-4000-8000-000000000002', 'quantity', 1)),
        'pix', now(), null, null)$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
select rls_test.expect_blocked('sem assinatura: finance_period_totals / B',
    $$select public.finance_period_totals(
        'bbbbbbbb-0000-4000-8000-000000000002', now() - interval '1 day', now() + interval '1 day')$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
select rls_test.expect_blocked('sem assinatura: products_finance_period_totals / B',
    $$select public.products_finance_period_totals(
        'bbbbbbbb-0000-4000-8000-000000000002', now() - interval '1 day', now() + interval '1 day')$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');
-- Another tenant's id still answers "not found", never leaks access state.
select rls_test.expect_blocked('sem assinatura: finance_period_totals / outro tenant',
    $$select public.finance_period_totals(
        'aaaaaaaa-0000-4000-8000-000000000001', now() - interval '1 day', now() + interval '1 day')$$,
    '22222222-2222-4222-8222-222222222222', 'P0002');
select rls_test.expect_blocked('billing_require_access não é RPC',
    $$select public.billing_require_access('bbbbbbbb-0000-4000-8000-000000000002')$$,
    '22222222-2222-4222-8222-222222222222', '42501');

-- (c) A blocked owner keeps the profile and the billing status.
select rls_test.expect_visible('sem assinatura: barbershops / B', 'public.barbershops', '22222222-2222-4222-8222-222222222222', 1);
select rls_test.expect_visible('sem assinatura: billing_subscriptions / B', 'public.billing_subscriptions', '22222222-2222-4222-8222-222222222222', 1);
do $$
declare v_row record; v_updated bigint;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select * into v_row from public.billing_owner_status();
    if v_row.status <> 'pending' or v_row.has_access then
        raise exception 'FALHOU billing_owner_status sem assinatura: %', row_to_json(v_row);
    end if;
    if public.billing_caller_has_access() then
        raise exception 'FALHOU billing_caller_has_access deveria ser false para B';
    end if;
    update public.barbershops set name = 'Naval B (bloqueada)'
     where id = 'bbbbbbbb-0000-4000-8000-000000000002';
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
        raise exception 'FALHOU dono bloqueado atualiza o perfil: %', v_updated;
    end if;
    raise notice 'OK dono sem assinatura lê/atualiza perfil e vê o status da assinatura';
end $$;

-- (b) Owners with access keep working: A is 'active'.
do $$
declare v_count bigint; v_totals jsonb;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    if not public.billing_caller_has_access() then
        raise exception 'FALHOU billing_caller_has_access deveria ser true para A';
    end if;
    select count(*) into v_count from public.services;
    if v_count < 2 then raise exception 'FALHOU services A com assinatura ativa: %', v_count; end if;
    select count(*) into v_count from public.appointments;
    if v_count < 1 then raise exception 'FALHOU appointments A com assinatura ativa: %', v_count; end if;
    select count(*) into v_count from public.products_list_catalog();
    if v_count < 1 then raise exception 'FALHOU products_list_catalog A: %', v_count; end if;
    select public.finance_period_totals('aaaaaaaa-0000-4000-8000-000000000001',
        now() - interval '1 day', now() + interval '1 day') into v_totals;
    if v_totals is null then raise exception 'FALHOU finance_period_totals A'; end if;
    insert into public.expense_categories (profile_id, name)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'Categoria paga A');
    raise notice 'OK dono com assinatura ativa usa tabelas e RPCs';
end $$;

-- ...and 'exempt' unlocks B again.
set local role postgres;
update public.billing_subscriptions set status = 'exempt' where barbershop_id = 'bbbbbbbb-0000-4000-8000-000000000002';
set local role authenticated;
select rls_test.expect_visible('isenta: services / B', 'public.services', '22222222-2222-4222-8222-222222222222', 1);
do $$
declare v_count bigint;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select count(*) into v_count from public.products_list_catalog();
    if v_count <> 1 then raise exception 'FALHOU products_list_catalog B isenta: %', v_count; end if;
    perform public.products_finance_period_totals('bbbbbbbb-0000-4000-8000-000000000002',
        now() - interval '1 day', now() + interval '1 day');
    raise notice 'OK barbearia isenta volta a usar o painel';
end $$;
set local role postgres;
update public.billing_subscriptions set status = 'pending' where barbershop_id = 'bbbbbbbb-0000-4000-8000-000000000002';

-- (d) anon public booking is unchanged by the authenticated-only paywall.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select rls_test.expect_visible('anon services (paywall não afeta)', 'public.services', null::uuid, 3);
select rls_test.expect_visible('anon working hours (paywall não afeta)', 'public.barbershop_working_hours', null::uuid, 14);
do $$
declare v_count bigint; v_date text;
begin
    select test_date::text into v_date from rls_test.ctx;
    select count(*) into v_count from public.get_public_busy_times('naval-a', v_date);
    if v_count < 1 then raise exception 'FALHOU anon get_public_busy_times A: %', v_count; end if;
    raise notice 'OK anon get_public_busy_times segue funcionando (%)', v_count;
end $$;
insert into public.appointments
    (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
select 'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
       'cccccccc-0000-4000-8000-000000000001'::uuid,
       'Público 2', '+55 85 96666-1234',
       (c.test_date + interval '4 day' + time '13:00') at time zone 'America/Fortaleza',
       (c.test_date + interval '4 day' + time '13:30') at time zone 'America/Fortaleza',
       'confirmed'
  from rls_test.ctx c;
select 'OK anon segue agendando em barbearia com assinatura' as resultado;
select rls_test.expect_blocked('anon billing_caller_has_access',
    $$select public.billing_caller_has_access()$$, null::uuid, '42501');

-- Length limits on public booking fields (same as the API: 100 / 25).
select rls_test.expect_blocked('anon appointment insert / nome > 100',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'aaaaaaaa-0000-4000-8000-000000000001',
             'cccccccc-0000-4000-8000-000000000001', repeat('N', 101), '+55 85 97777-1234',
             (c.test_date + interval '5 day' + time '13:00') at time zone 'America/Fortaleza',
             (c.test_date + interval '5 day' + time '13:30') at time zone 'America/Fortaleza',
             'confirmed'
        from rls_test.ctx c$$,
    null::uuid, '23514');
select rls_test.expect_blocked('anon appointment insert / telefone > 25',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'aaaaaaaa-0000-4000-8000-000000000001',
             'cccccccc-0000-4000-8000-000000000001', 'Público 3', '+55 85 97777-1234 ramal 12345',
             (c.test_date + interval '5 day' + time '14:00') at time zone 'America/Fortaleza',
             (c.test_date + interval '5 day' + time '14:30') at time zone 'America/Fortaleza',
             'confirmed'
        from rls_test.ctx c$$,
    -- The guardrail trigger (202612050001) refuses it first as an invalid phone.
    null::uuid, '22023');

-- Anti-spam: the public link accepts at most 3 future bookings per phone and
-- barbershop (any variant of the number counts as the same phone).
do $$
begin
    insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    select 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
           'Spam ' || v.n, v.phone,
           (c.test_date + interval '6 day' + v.at) at time zone 'America/Fortaleza',
           (c.test_date + interval '6 day' + v.at + interval '30 minutes') at time zone 'America/Fortaleza',
           'confirmed'
      from rls_test.ctx c
     cross join (values (1, '85 95555-0101', time '09:00'),
                        (2, '+55 85 95555-0101', time '10:00'),
                        (3, '085955550101', time '11:00')) as v(n, phone, at);
    raise notice 'OK anon até 3 agendamentos futuros por telefone';
end $$;
select rls_test.expect_blocked('anon 4º agendamento futuro do mesmo telefone',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'aaaaaaaa-0000-4000-8000-000000000001',
             'cccccccc-0000-4000-8000-000000000001', 'Spam 4', '(85) 95555-0101',
             (c.test_date + interval '6 day' + time '12:00') at time zone 'America/Fortaleza',
             (c.test_date + interval '6 day' + time '12:30') at time zone 'America/Fortaleza',
             'confirmed'
        from rls_test.ctx c$$,
    null::uuid, 'PT429');

set local role authenticated;
do $$
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    -- The owner can still book the same customer from the dashboard.
    insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    select 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
           'Spam 5', '85 95555-0101',
           (c.test_date + interval '6 day' + time '16:00') at time zone 'America/Fortaleza',
           (c.test_date + interval '6 day' + time '16:30') at time zone 'America/Fortaleza',
           'confirmed'
      from rls_test.ctx c;
    raise notice 'OK dono agenda além do limite pelo painel';
end $$;

-- Booking notifications: who created each appointment (set by the database,
-- never by the caller) and the owner's notification preferences.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
    insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status, source)
    select 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
           'Origem Forjada', '85 94444-0101',
           (c.test_date + interval '7 day' + time '09:00') at time zone 'America/Fortaleza',
           (c.test_date + interval '7 day' + time '09:30') at time zone 'America/Fortaleza',
           'confirmed', 'owner'
      from rls_test.ctx c;
end $$;

set local role authenticated;
do $$
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.appointments set source = 'public' where customer_name = 'Spam 5';
end $$;

set local role postgres;
do $$
declare
    v_sources text;
    v_email boolean;
    v_sound boolean;
begin
    select string_agg(customer_name || '=' || source, ', ' order by customer_name) into v_sources
      from public.appointments
     where customer_name in ('Spam 1', 'Spam 5', 'Origem Forjada');
    if v_sources is distinct from 'Origem Forjada=public, Spam 1=public, Spam 5=owner' then
        raise exception 'FALHOU origem do agendamento: %', v_sources;
    end if;

    select notify_booking_email, notify_booking_sound into v_email, v_sound
      from public.barbershops where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    if v_email is distinct from true or v_sound is distinct from true then
        raise exception 'FALHOU preferências de aviso padrão: e-mail %, som %', v_email, v_sound;
    end if;
    raise notice 'OK origem do agendamento (link=public, painel=owner, não forjável) e avisos ligados por padrão';
end $$;

set local role authenticated;
do $$
declare
    v_rows integer;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    update public.barbershops set notify_booking_email = false
     where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    get diagnostics v_rows = row_count;
    if v_rows <> 0 then
        raise exception 'FALHOU dono B alterou aviso da barbearia A';
    end if;

    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.barbershops set notify_booking_sound = false
     where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
        raise exception 'FALHOU dono A não conseguiu desligar o som';
    end if;
    raise notice 'OK preferências de aviso só pelo próprio dono';
end $$;

-- Public booking guardrails (also for calls that skip the API and hit the
-- database with the publishable key): future and within 90 days, a valid
-- phone, and at most 20 link bookings per barbershop every 10 minutes.
set local role postgres;
update public.billing_subscriptions set status = 'exempt'
 where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role anon;
select set_config('request.jwt.claim.sub', '', true);

select rls_test.expect_blocked('anon agendamento a mais de 90 dias',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
             'Longe', '85 93333-0101',
             (current_date + 120 + time '10:00') at time zone 'America/Fortaleza', (current_date + 120 + time '10:30') at time zone 'America/Fortaleza', 'confirmed'$$,
    null::uuid, '22023');
select rls_test.expect_blocked('anon agendamento no passado',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
              'Passado', '85 93333-0102', now() - interval '2 days', now() - interval '2 days' + interval '30 minutes', 'confirmed')$$,
    null::uuid, 'ANY');
select rls_test.expect_blocked('anon agendamento com telefone inválido',
    $$insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      select 'aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
             'Sem fone', 'abc',
             (current_date + 20 + time '10:00') at time zone 'America/Fortaleza', (current_date + 20 + time '10:30') at time zone 'America/Fortaleza', 'confirmed'$$,
    null::uuid, '22023');

do $$
declare
    v_index integer;
    v_state text := null;
    v_blocked_at integer;
begin
    for v_index in 1..30 loop
        begin
            insert into public.appointments
                (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
            values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
                    'Rajada ' || v_index, '85 92222-' || lpad(v_index::text, 4, '0'),
                    (current_date + 30 + v_index / 10 + time '08:00' + (v_index % 10) * interval '1 hour') at time zone 'America/Fortaleza',
                    (current_date + 30 + v_index / 10 + time '08:30' + (v_index % 10) * interval '1 hour') at time zone 'America/Fortaleza',
                    'confirmed');
        exception when others then
            v_state := sqlstate;
            v_blocked_at := v_index;
            exit;
        end;
    end loop;
    if v_state is distinct from 'PT430' then
        raise exception 'FALHOU limite por barbearia: esperava PT430, vi %', coalesce(v_state, 'nenhum bloqueio');
    end if;
    raise notice 'OK no máximo 20 agendamentos pelo link por barbearia a cada 10 minutos (bloqueou na tentativa %)', v_blocked_at;
end $$;

set local role postgres;
do $$
declare
    v_recent bigint;
begin
    select count(*) into v_recent from public.appointments
     where profile_id = 'aaaaaaaa-0000-4000-8000-000000000001'
       and source = 'public' and created_at > now() - interval '10 minutes';
    if v_recent <> 20 then
        raise exception 'FALHOU limite por barbearia: % agendamentos pelo link na janela (esperava 20)', v_recent;
    end if;
end $$;

set local role authenticated;
do $$
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    -- The owner is not affected by the link limits.
    insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001',
            'Dono longe', '85 91111-0101',
            (current_date + 200 + time '10:00') at time zone 'America/Fortaleza', (current_date + 200 + time '10:30') at time zone 'America/Fortaleza', 'confirmed');
    raise notice 'OK dono agenda além de 90 dias e depois da rajada pelo painel';
end $$;

set local role postgres;
do $$
begin
    if to_regprocedure('public.get_public_busy_times(uuid, timestamptz, timestamptz)') is not null then
        raise exception 'FALHOU sobrecarga legada get_public_busy_times(uuid, ...) ainda existe';
    end if;
    raise notice 'OK get_public_busy_times(uuid, ...) legado removido';
end $$;

-- The backend billing module (billingStore.js) uses the service_role key.
-- Recent Supabase projects grant nothing to service_role by default, so the
-- table privileges it needs must be explicit.
set local role service_role;
do $$
declare v_count int;
begin
    select count(*) into v_count from public.billing_subscriptions;
    update public.billing_subscriptions set billing_type = 'PIX', asaas_checkout_id = 'chk_rls_test'
     where barbershop_id = (select barbershop_id from public.billing_subscriptions limit 1);
    select count(*) into v_count from public.billing_subscriptions where asaas_checkout_id = 'chk_rls_test';
    if v_count <> 1 then
        raise exception 'FALHOU service_role asaas_checkout_id: %', v_count;
    end if;
    insert into public.billing_events (id, event, asaas_subscription_id)
    values ('evt_rls_test', 'PAYMENT_CONFIRMED', 'sub_rls_test')
    on conflict (id) do nothing;
    select count(*) into v_count from public.billing_events where id = 'evt_rls_test';
    if v_count <> 1 then
        raise exception 'FALHOU service_role billing_events: %', v_count;
    end if;
    -- Admin panel (adminStore.js) lists barbershops with their subscription.
    select count(*) into v_count
      from public.barbershops b
      join public.billing_subscriptions s on s.barbershop_id = b.id;
    if v_count < 1 then
        raise exception 'FALHOU service_role lista barbearias: %', v_count;
    end if;
    raise notice 'OK service_role lê e grava as tabelas de cobrança';
end $$;

set local role postgres;
-- TRUNCATE ignores RLS: API roles must never hold it (nor TRIGGER/REFERENCES)
-- on any public table. Supabase default privileges used to grant them on the
-- first tables; 202612010001 revokes them (also for future tables).
do $$
declare v_grants text;
begin
    select string_agg(table_name || ':' || privilege_type || ':' || grantee, ', ')
      into v_grants
      from information_schema.role_table_grants
     where table_schema = 'public'
       and grantee in ('anon', 'authenticated')
       and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES');
    if v_grants is not null then
        raise exception 'FALHOU papéis da API com TRUNCATE/TRIGGER/REFERENCES: %', v_grants;
    end if;
    raise notice 'OK anon/authenticated sem TRUNCATE, TRIGGER ou REFERENCES';
end $$;

-- ---------------------------------------------------------------------------
-- Phone numbers: one customer per real number (+55, missing 9, trunk 0,
-- missing DDD filled with the barbershop's DDD). Shop A phone is +55 85 ...
-- ---------------------------------------------------------------------------

set local role postgres;

do $$
declare
    v_case record;
    v_got text;
begin
    for v_case in
        select * from (values
            ('84996590488',        '84996590488'),
            ('8496590488',         '84996590488'),
            ('+55 84 99659-0488',  '84996590488'),
            ('5584996590488',      '84996590488'),
            ('558496590488',       '84996590488'),
            ('(084) 99659-0488',   '84996590488'),
            ('084 9659-0488',      '84996590488'),
            ('(84) 3221-0000',     '8432210000'),
            ('+55 84 3221-0000',   '8432210000'),
            ('99659-0488',         null),
            ('12345',              null),
            ('8412345',            null)
        ) as t(input, expected)
    loop
        v_got := public.normalize_br_phone(v_case.input);
        if v_got is distinct from v_case.expected then
            raise exception 'FALHOU normalize_br_phone(%): esperava %, vi %', v_case.input, v_case.expected, v_got;
        end if;
    end loop;
    raise notice 'OK telefone normalizado (+55, sem 9, 0 do DDD, fixo, inválido)';
end $$;

do $$
declare
    v_shop constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
    v_customer uuid;
    v_count bigint;
    v_linked bigint;
    v_phone text;
    -- Relative and far from the other fixtures: a fixed date ends up on a slot they use.
    v_first constant timestamptz := (current_date + 300 + time '10:00') at time zone 'America/Fortaleza';
begin
    -- Typed without DDD: gets the barbershop's DDD (85).
    insert into public.customers (profile_id, name, phone)
    values (v_shop, 'Tel Sem DDD', '99659-0488')
    returning id, phone into v_customer, v_phone;
    if v_phone is distinct from '85996590488' then
        raise exception 'FALHOU DDD da barbearia no cliente: %', v_phone;
    end if;

    -- The same person booking with and without the 9, with +55 and without DDD.
    insert into public.appointments
        (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    values
        (v_shop, 'cccccccc-0000-4000-8000-000000000001', 'Tel A', '8596590488',        v_first, v_first + interval '30 minutes', 'confirmed'),
        (v_shop, 'cccccccc-0000-4000-8000-000000000001', 'Tel B', '+55 85 99659-0488', v_first + interval '1 day', v_first + interval '1 day' + interval '30 minutes', 'confirmed'),
        (v_shop, 'cccccccc-0000-4000-8000-000000000001', 'Tel C', '9659-0488',         v_first + interval '2 days', v_first + interval '2 days' + interval '30 minutes', 'confirmed');

    select count(*) into v_count from public.customers
     where profile_id = v_shop and phone_normalized = '85996590488';
    select count(*) into v_linked from public.appointments
     where profile_id = v_shop and customer_id = v_customer and starts_at >= v_first;
    if v_count <> 1 or v_linked <> 3 then
        raise exception 'FALHOU mesmo cliente para variações do número: % clientes, % agendamentos ligados', v_count, v_linked;
    end if;

    select customer_phone into v_phone from public.appointments
     where profile_id = v_shop and starts_at = v_first + interval '2 days';
    if v_phone is distinct from '8596590488' then
        raise exception 'FALHOU DDD da barbearia no agendamento: %', v_phone;
    end if;
    raise notice 'OK agendamentos com e sem 9, +55 e sem DDD caem no mesmo cliente';
end $$;

-- ---------------------------------------------------------------------------
-- Legal acceptances: own rows only, append-only, server clock.
-- ---------------------------------------------------------------------------
set local role authenticated;
do $$
declare v_at timestamptz;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    insert into public.legal_acceptances (user_id, document, version, ip)
    values ('11111111-1111-4111-8111-111111111111', 'terms', '2026-12-15', '203.0.113.7')
    returning accepted_at into v_at;
    if v_at is null then
        raise exception 'FALHOU aceite sem data do servidor';
    end if;
    raise notice 'OK dono registra o próprio aceite';
end $$;

select rls_test.expect_visible('legal_acceptances / owner B', 'public.legal_acceptances',
    '22222222-2222-4222-8222-222222222222', 0);

select rls_test.expect_blocked('legal_acceptances / aceite em nome de outro',
    $$insert into public.legal_acceptances (user_id, document, version)
      values ('11111111-1111-4111-8111-111111111111', 'terms', '2026-12-15-b')$$,
    '22222222-2222-4222-8222-222222222222');

select rls_test.expect_blocked('legal_acceptances / data forjada (sem grant de coluna)',
    $$insert into public.legal_acceptances (user_id, document, version, accepted_at)
      values ('11111111-1111-4111-8111-111111111111', 'privacy', '2026-12-15', '2020-01-01')$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked('legal_acceptances update / append-only',
    $$update public.legal_acceptances set version = 'outra'$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked('legal_acceptances delete / append-only',
    $$delete from public.legal_acceptances$$,
    '11111111-1111-4111-8111-111111111111');

-- Regression (202612040003): the owner must be able to edit a manual expense.
-- The stock-expense guard used to call erasing_barbershop(), which the owner
-- cannot execute, and every UPDATE failed with "permission denied".
set local role postgres;
update public.billing_subscriptions set status = 'exempt'
 where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare
    v_rows integer;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    update public.expenses set description = 'Papelaria A (editada)'
     where id = '88888888-0000-4000-8000-000000000001';
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
        raise exception 'FALHOU dono não editou a própria despesa manual (% linhas)', v_rows;
    end if;
    raise notice 'OK dono edita a própria despesa manual';
end $$;

-- ---------------------------------------------------------------------------
-- Data subject rights: erase a customer, export and delete the account.
-- ---------------------------------------------------------------------------
set local role anon;
select rls_test.expect_blocked('anon customers_erase (sem EXECUTE)',
    $$select public.customers_erase('dddddddd-0000-4000-8000-000000000001')$$, null);
select rls_test.expect_blocked('anon account_export (sem EXECUTE)',
    $$select public.account_export()$$, null);
select rls_test.expect_blocked('anon account_delete (sem EXECUTE)',
    $$select public.account_delete()$$, null);

set local role authenticated;
select rls_test.expect_blocked('customers_erase / cliente de outra barbearia',
    $$select public.customers_erase('dddddddd-0000-4000-8000-000000000001')$$,
    '22222222-2222-4222-8222-222222222222', 'P0002');

do $$
declare
    v_left bigint;
    v_named bigint;
    v_kept bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    select count(*) into v_kept from public.appointments
     where customer_id = 'dddddddd-0000-4000-8000-000000000001';

    perform public.customers_erase('dddddddd-0000-4000-8000-000000000001');

    select count(*) into v_left from public.customers where id = 'dddddddd-0000-4000-8000-000000000001';
    select count(*) into v_named from public.appointments
     where customer_name = 'Ret Due' or customer_id = 'dddddddd-0000-4000-8000-000000000001';
    if v_left <> 0 or v_named <> 0 then
        raise exception 'FALHOU exclusão de cliente: % cliente(s), % agendamento(s) com nome', v_left, v_named;
    end if;
    if (select count(*) from public.appointments where customer_name = 'Cliente removido') < v_kept then
        raise exception 'FALHOU exclusão de cliente: agendamentos anonimizados sumiram';
    end if;
    if exists (select 1 from public.customer_reminders where customer_id = 'dddddddd-0000-4000-8000-000000000001')
       or exists (select 1 from public.customer_opt_out_events where customer_id = 'dddddddd-0000-4000-8000-000000000001') then
        raise exception 'FALHOU exclusão de cliente: avisos ou recusas ficaram';
    end if;
    raise notice 'OK dono exclui cliente e mantém agendamentos sem nome e telefone';
end $$;

do $$
declare
    v_export jsonb;
begin
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    v_export := public.account_export();
    -- B is blocked (no subscription) and still gets its data: rights do not
    -- depend on paying.
    if v_export -> 'barbershop' ->> 'id' <> 'bbbbbbbb-0000-4000-8000-000000000002'
       or jsonb_array_length(v_export -> 'customers') = 0
       or jsonb_array_length(v_export -> 'appointments') = 0
       or exists (select 1 from jsonb_array_elements((v_export -> 'customers') || (v_export -> 'appointments')) x
                   where x ->> 'profile_id' <> 'bbbbbbbb-0000-4000-8000-000000000002') then
        raise exception 'FALHOU exportação isolada: %', v_export -> 'barbershop';
    end if;
    raise notice 'OK exportação traz só os dados da própria barbearia';
end $$;

-- ---------------------------------------------------------------------------
-- Push devices: owner-only, written only through push_subscribe/unsubscribe,
-- push-service hosts only, at most 10 devices per barbershop.
-- ---------------------------------------------------------------------------

select rls_test.expect_blocked('anon push_subscribe (sem EXECUTE)',
    $$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/anon', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', null)$$, null);

select rls_test.expect_blocked('push_subscriptions insert direto',
    $$insert into public.push_subscriptions (profile_id, user_id, endpoint, p256dh, auth_secret)
      values ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
              'https://fcm.googleapis.com/fcm/send/direto', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA')$$,
    '11111111-1111-4111-8111-111111111111');

select rls_test.expect_blocked('push_subscribe recusa endereço fora dos serviços de push',
    $$select public.push_subscribe('https://interno.exemplo.local/hook', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', null)$$,
    '11111111-1111-4111-8111-111111111111', '23514');

do $$
declare v_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    perform public.push_subscribe('https://fcm.googleapis.com/fcm/send/aparelho-a', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', 'Teste A');
    perform public.push_subscribe('https://web.push.apple.com/aparelho-a2', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', null);

    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select count(*) into v_count from public.push_subscriptions;
    if v_count <> 0 then raise exception 'FALHOU B vê aparelhos de A: %', v_count; end if;
    -- B cannot remove A's device.
    perform public.push_unsubscribe('https://fcm.googleapis.com/fcm/send/aparelho-a');

    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    select count(*) into v_count from public.push_subscriptions;
    if v_count <> 2 then raise exception 'FALHOU A deveria ver 2 aparelhos, vê %', v_count; end if;
    raise notice 'OK aparelhos de push isolados por dono';
end $$;

-- B has no subscription here: activating push is refused like other panel RPCs.
select rls_test.expect_blocked('push_subscribe sem assinatura (B bloqueada)',
    $$select public.push_subscribe('https://web.push.apple.com/aparelho-b', 'B' || repeat('A', 86), repeat('A', 22), null)$$,
    '22222222-2222-4222-8222-222222222222', 'PT402');

set local role postgres;
update public.billing_subscriptions set status = 'exempt' where barbershop_id = 'bbbbbbbb-0000-4000-8000-000000000002';
set local role authenticated;

do $$
declare v_count bigint;
begin

    -- Same browser, new login: the device moves to B.
    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    perform public.push_subscribe('https://web.push.apple.com/aparelho-a2', 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', null);
    select count(*) into v_count from public.push_subscriptions;
    if v_count <> 1 then raise exception 'FALHOU aparelho não passou para B: %', v_count; end if;
    perform public.push_unsubscribe('https://web.push.apple.com/aparelho-a2');
    select count(*) into v_count from public.push_subscriptions;
    if v_count <> 0 then raise exception 'FALHOU B não removeu o próprio aparelho: %', v_count; end if;
    raise notice 'OK aparelho troca de dono e o dono remove o próprio aparelho';

    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    for i in 1..12 loop
        perform public.push_subscribe('https://fcm.googleapis.com/fcm/send/limite-' || i, 'BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'AAAAAAAAAAAAAAAAAAAAAA', null);
    end loop;
    select count(*) into v_count from public.push_subscriptions;
    -- Which ones stay is not checked here: the whole suite is one transaction,
    -- so now() (created_at) is the same for every device. In production each
    -- subscribe is its own request, so the oldest devices are the ones dropped.
    if v_count <> 10 then raise exception 'FALHOU limite de 10 aparelhos: %', v_count; end if;
    raise notice 'OK no máximo 10 aparelhos por barbearia';
end $$;

do $$
declare v_export jsonb;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    v_export := public.account_export();
    if jsonb_array_length(v_export -> 'push_devices') <> 10
       or (v_export -> 'push_devices' -> 0) ? 'p256dh'
       or (v_export -> 'push_devices' -> 0) ? 'auth_secret' then
        raise exception 'FALHOU exportação dos aparelhos de push: %', v_export -> 'push_devices' -> 0;
    end if;
    raise notice 'OK exportação lista os aparelhos de push, sem as chaves';
end $$;

-- Booking pushes (notificationStore.js) read the owner's devices and drop the
-- gone ones with the service_role key (the public booking runs as anon).
set local role service_role;
do $$
declare v_count bigint;
begin
    select count(*) into v_count from public.push_subscriptions;
    if v_count < 1 then raise exception 'FALHOU service_role não lê push_subscriptions: %', v_count; end if;
    delete from public.push_subscriptions where id = (select id from public.push_subscriptions limit 1);
    if (select count(*) from public.push_subscriptions) <> v_count - 1 then
        raise exception 'FALHOU service_role não apaga aparelho de push';
    end if;
    raise notice 'OK service_role lê e apaga aparelhos de push';
end $$;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Schedule blocks: owner-only; no confirmed appointment inside a block (public
-- link or panel, PT409); no block over a confirmed appointment (PT409); the
-- public page sees blocks as busy time.
-- ---------------------------------------------------------------------------

set local role postgres;
-- Day 60 ahead: free of the fixtures above. 15:00 is taken in A's agenda; a
-- cancelled 12:15 is there to be restored into the block later.
insert into public.appointments
    (id, profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
values
    ('ffffffff-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-000000000001',
     'cccccccc-0000-4000-8000-000000000001', 'Cliente Bloqueio', '+55 85 97777-0001',
     ((current_date + 60) + time '15:00') at time zone 'America/Fortaleza',
     ((current_date + 60) + time '15:30') at time zone 'America/Fortaleza', 'confirmed'),
    ('ffffffff-0000-4000-8000-0000000000b2', 'aaaaaaaa-0000-4000-8000-000000000001',
     'cccccccc-0000-4000-8000-000000000001', 'Cliente Cancelado', '+55 85 97777-0002',
     ((current_date + 60) + time '12:15') at time zone 'America/Fortaleza',
     ((current_date + 60) + time '12:45') at time zone 'America/Fortaleza', 'cancelled');
-- Earlier sections already used A's link burst limit (PT430, tested above);
-- age those bookings so this section only meets the block check.
update public.appointments set created_at = created_at - interval '1 hour'
 where profile_id = 'aaaaaaaa-0000-4000-8000-000000000001' and source = 'public';
set local role authenticated;

select rls_test.expect_blocked('B cria bloqueio na agenda de A',
    $$insert into public.schedule_blocks (profile_id, starts_at, ends_at)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              ((current_date + 100) + time '10:00') at time zone 'America/Fortaleza',
              ((current_date + 100) + time '11:00') at time zone 'America/Fortaleza')$$,
    '22222222-2222-4222-8222-222222222222');

-- Same refusal over a booked client: PT409 here would reveal A's agenda to B.
select rls_test.expect_blocked('B não descobre cliente de A tentando bloquear o horário',
    $$insert into public.schedule_blocks (profile_id, starts_at, ends_at)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              ((current_date + 60) + time '14:00') at time zone 'America/Fortaleza',
              ((current_date + 60) + time '16:00') at time zone 'America/Fortaleza')$$,
    '22222222-2222-4222-8222-222222222222');

select rls_test.expect_blocked('bloqueio por cima de cliente confirmado',
    $$insert into public.schedule_blocks (profile_id, starts_at, ends_at)
      values ('aaaaaaaa-0000-4000-8000-000000000001',
              ((current_date + 60) + time '14:00') at time zone 'America/Fortaleza',
              ((current_date + 60) + time '16:00') at time zone 'America/Fortaleza')$$,
    '11111111-1111-4111-8111-111111111111', 'PT409');

do $$
declare v_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    insert into public.schedule_blocks (profile_id, starts_at, ends_at, reason)
    values ('aaaaaaaa-0000-4000-8000-000000000001',
            ((current_date + 60) + time '12:00') at time zone 'America/Fortaleza',
            ((current_date + 60) + time '13:00') at time zone 'America/Fortaleza',
            'Almoço');
    select count(*) into v_count from public.schedule_blocks;
    if v_count <> 1 then raise exception 'FALHOU A deveria ver 1 bloqueio, vê %', v_count; end if;

    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select count(*) into v_count from public.schedule_blocks;
    if v_count <> 0 then raise exception 'FALHOU B vê bloqueios de A: %', v_count; end if;
    delete from public.schedule_blocks;
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'FALHOU B apagou bloqueio de A'; end if;
    raise notice 'OK bloqueios isolados por dono';
end $$;

do $$
declare v_blocks jsonb;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    v_blocks := public.account_export() -> 'schedule_blocks';
    if jsonb_array_length(coalesce(v_blocks, '[]')) <> 1 or v_blocks -> 0 ->> 'reason' is distinct from 'Almoço' then
        raise exception 'FALHOU exportação dos bloqueios da agenda: %', v_blocks;
    end if;

    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    v_blocks := public.account_export() -> 'schedule_blocks';
    if v_blocks is distinct from '[]'::jsonb then
        raise exception 'FALHOU exportação de B traz bloqueios de outra barbearia: %', v_blocks;
    end if;
    raise notice 'OK exportação traz os bloqueios só da própria barbearia';
end $$;

-- Expenses: one idempotency key per barbershop (202612240001).
do $$
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    insert into public.expenses (profile_id, description, amount, spent_at, idempotency_key)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'Café', 10, now(), '66666666-0000-4000-8000-000000000001');
    raise notice 'OK dono registra despesa com chave de idempotência';
end $$;

select rls_test.expect_blocked(
    'expenses insert / idempotency key repetida',
    $$insert into public.expenses (profile_id, description, amount, spent_at, idempotency_key)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'Café de novo', 10, now(), '66666666-0000-4000-8000-000000000001')$$,
    '11111111-1111-4111-8111-111111111111', '23505');

-- Booking page personalization (202612170001).
do $$
declare v_count bigint; v_page record; v_export jsonb;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    insert into public.booking_page_settings (profile_id, accent, welcome_message)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'blue', 'Bem-vindo!');
    insert into public.booking_page_images (profile_id, kind, image)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'cover', '\xffd8ffe00001'::bytea);

    v_export := public.account_export();
    if v_export -> 'booking_page' ->> 'accent' is distinct from 'blue'
       or v_export -> 'booking_page_images' -> 0 ->> 'jpeg_base64' is distinct from encode('\xffd8ffe00001'::bytea, 'base64') then
        raise exception 'FALHOU exportação da personalização: %', v_export -> 'booking_page_images';
    end if;

    perform rls_test.actor('22222222-2222-4222-8222-222222222222');
    select (select count(*) from public.booking_page_settings) + (select count(*) from public.booking_page_images) into v_count;
    if v_count <> 0 then raise exception 'FALHOU B vê a personalização de A: %', v_count; end if;
    update public.booking_page_settings set accent = 'red';
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'FALHOU B mudou a página de A'; end if;
    delete from public.booking_page_images;
    get diagnostics v_count = row_count;
    if v_count <> 0 then raise exception 'FALHOU B apagou a foto de A'; end if;
    raise notice 'OK personalização isolada por dono';
end $$;

select rls_test.expect_blocked('B envia foto para a página de A',
    $$insert into public.booking_page_images (profile_id, kind, image)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'logo', '\xffd8ffe0'::bytea)$$,
    '22222222-2222-4222-8222-222222222222');
select rls_test.expect_blocked('foto que não é JPEG',
    $$insert into public.booking_page_images (profile_id, kind, image)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'logo', '\x89504e47'::bytea)$$,
    '11111111-1111-4111-8111-111111111111', '23514');
select rls_test.expect_blocked('foto acima de 300 KB',
    $$insert into public.booking_page_images (profile_id, kind, image)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'logo', '\xffd8ff'::bytea || decode(repeat('00', 307200), 'hex'))$$,
    '11111111-1111-4111-8111-111111111111', '23514');

set local role anon;
select rls_test.actor(null);
select rls_test.expect_blocked('visitante lê a tabela de fotos', $$select 1 from public.booking_page_images$$, null);
select rls_test.expect_blocked('visitante lê a tabela da página', $$select 1 from public.booking_page_settings$$, null);
set local role postgres;

do $$
declare v_slug text; v_page record; v_status text; v_end date;
begin
    select slug into v_slug from public.barbershops where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    select status, current_period_end into v_status, v_end from public.billing_subscriptions
     where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';

    set local role anon;
    select * into v_page from public.get_public_booking_page(v_slug);
    if v_page.accent is distinct from 'blue' or v_page.cover_version is null or v_page.logo_version is not null then
        raise exception 'FALHOU página pública personalizada: %', v_page;
    end if;
    if public.get_public_booking_image(v_slug, 'cover') is null or public.get_public_booking_image(v_slug, 'logo') is not null then
        raise exception 'FALHOU foto pública';
    end if;

    set local role postgres;
    update public.billing_subscriptions set status = 'pending', current_period_end = null
     where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';
    set local role anon;
    if public.get_public_booking_image(v_slug, 'cover') is not null
       or exists (select 1 from public.get_public_booking_page(v_slug)) then
        raise exception 'FALHOU barbearia sem assinatura mostra a foto';
    end if;
    set local role postgres;
    update public.billing_subscriptions set status = v_status, current_period_end = v_end
     where barbershop_id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise notice 'OK personalização pública só com assinatura';
end $$;

-- The admin panel lists and removes photos, but cannot read their content.
set local role service_role;
do $$
declare v_count bigint;
begin
    begin
        perform image from public.booking_page_images;
        raise exception 'FALHOU service_role lê o conteúdo das fotos';
    exception when insufficient_privilege then null;
    end;
    delete from public.booking_page_images where profile_id = 'aaaaaaaa-0000-4000-8000-000000000001' and kind = 'cover';
    get diagnostics v_count = row_count;
    if v_count <> 1 then raise exception 'FALHOU admin não removeu a foto'; end if;
    raise notice 'OK admin remove a foto sem ler o conteúdo';
end $$;
set local role authenticated;

select rls_test.expect_blocked('dono marca cliente dentro do bloqueio',
    $$insert into public.appointments (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Encaixe', '+55 85 97777-0003',
              ((current_date + 60) + time '12:30') at time zone 'America/Fortaleza',
              ((current_date + 60) + time '13:00') at time zone 'America/Fortaleza', 'confirmed')$$,
    '11111111-1111-4111-8111-111111111111', 'PT409');

select rls_test.expect_blocked('desfazer cancelamento dentro do bloqueio',
    $$update public.appointments set status = 'confirmed' where id = 'ffffffff-0000-4000-8000-0000000000b2'$$,
    '11111111-1111-4111-8111-111111111111', 'PT409');

set local role anon;
select rls_test.expect_blocked('anon lê bloqueios',
    $$select * from public.schedule_blocks$$, null);

select rls_test.expect_blocked('cliente agenda pelo link dentro do bloqueio',
    $$insert into public.appointments (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
      values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Cliente Link', '85977770004',
              ((current_date + 60) + time '11:45') at time zone 'America/Fortaleza',
              ((current_date + 60) + time '12:15') at time zone 'America/Fortaleza', 'confirmed')$$,
    null, 'PT409');

do $$
declare v_count bigint;
begin
    perform rls_test.actor(null);
    select count(*) into v_count
      from public.get_public_busy_times('naval-a', to_char(current_date + 60, 'YYYY-MM-DD')) t
     where t.starts_at = ((current_date + 60) + time '12:00') at time zone 'America/Fortaleza'
       and t.ends_at = ((current_date + 60) + time '13:00') at time zone 'America/Fortaleza';
    if v_count <> 1 then raise exception 'FALHOU bloqueio não aparece como ocupado na página pública: %', v_count; end if;

    -- Right after the block the link books normally.
    insert into public.appointments (profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'Cliente Link', '85977770004',
            ((current_date + 60) + time '13:00') at time zone 'America/Fortaleza',
            ((current_date + 60) + time '13:30') at time zone 'America/Fortaleza', 'confirmed');
    raise notice 'OK página pública vê o bloqueio como ocupado e agenda logo depois';
end $$;
set local role authenticated;

do $$
declare v_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    delete from public.schedule_blocks where reason = 'Almoço';
    update public.appointments set status = 'confirmed' where id = 'ffffffff-0000-4000-8000-0000000000b2';
    select count(*) into v_count from public.appointments where id = 'ffffffff-0000-4000-8000-0000000000b2' and status = 'confirmed';
    if v_count <> 1 then raise exception 'FALHOU horário não voltou depois de remover o bloqueio'; end if;
    raise notice 'OK remover o bloqueio libera o horário';

    -- Time that already started is out of the blocks' reach: a block may
    -- close the rest of a day with served customers, and a no-show under a
    -- block can be undone.
    set local role postgres;
    insert into public.appointments
        (id, profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status)
    values
        ('ffffffff-0000-4000-8000-0000000000b3', 'aaaaaaaa-0000-4000-8000-000000000001',
         'cccccccc-0000-4000-8000-000000000001', 'Cliente Atendido', '+55 85 97777-0005',
         now() - interval '9 hours', now() - interval '8 hours 30 minutes', 'confirmed'),
        ('ffffffff-0000-4000-8000-0000000000b4', 'aaaaaaaa-0000-4000-8000-000000000001',
         'cccccccc-0000-4000-8000-000000000001', 'Cliente Faltou', '+55 85 97777-0006',
         now() - interval '8 hours', now() - interval '7 hours 30 minutes', 'no_show');
    set local role authenticated;
    insert into public.schedule_blocks (profile_id, starts_at, ends_at, reason)
    values ('aaaaaaaa-0000-4000-8000-000000000001',
            now() - interval '10 hours', now() - interval '7 hours', 'Resto do dia');
    update public.appointments set status = 'confirmed' where id = 'ffffffff-0000-4000-8000-0000000000b4';
    select count(*) into v_count from public.appointments where id = 'ffffffff-0000-4000-8000-0000000000b4' and status = 'confirmed';
    if v_count <> 1 then raise exception 'FALHOU desfazer falta sob bloqueio'; end if;
    delete from public.schedule_blocks where reason = 'Resto do dia';
    raise notice 'OK bloqueio ignora horários que já começaram';

    -- Leave one block so account deletion proves it goes with the account.
    insert into public.schedule_blocks (profile_id, starts_at, ends_at)
    values ('aaaaaaaa-0000-4000-8000-000000000001',
            ((current_date + 61) + time '08:00') at time zone 'America/Fortaleza',
            ((current_date + 61) + time '18:00') at time zone 'America/Fortaleza');
    insert into public.booking_page_images (profile_id, kind, image)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 'logo', '\xffd8ffe0'::bytea);
end $$;

do $$
declare
    v_shop constant uuid := 'aaaaaaaa-0000-4000-8000-000000000001';
    v_table text;
    v_count bigint;
begin
    perform rls_test.actor('11111111-1111-4111-8111-111111111111');
    perform public.account_delete();

    perform rls_test.actor(null);
    set local role postgres;
    foreach v_table in array array[
        'services', 'barbershop_working_hours', 'appointments', 'customers', 'customer_reminders',
        'customer_opt_out_events', 'payments', 'payment_refunds', 'expenses', 'expense_categories',
        'products', 'inventory_movements', 'sales', 'sale_items', 'push_subscriptions',
        'schedule_blocks', 'booking_page_settings', 'booking_page_images'
    ]
    loop
        execute format('select count(*) from public.%I where profile_id = $1', v_table) into v_count using v_shop;
        if v_count <> 0 then
            raise exception 'FALHOU exclusão de conta: % linha(s) em %', v_count, v_table;
        end if;
    end loop;
    if exists (select 1 from public.barbershops where id = v_shop)
       or exists (select 1 from public.billing_subscriptions where barbershop_id = v_shop)
       or exists (select 1 from auth.users where id = '11111111-1111-4111-8111-111111111111') then
        raise exception 'FALHOU exclusão de conta: barbearia, assinatura ou usuário ficaram';
    end if;
    if not exists (select 1 from public.barbershops where id = 'bbbbbbbb-0000-4000-8000-000000000002') then
        raise exception 'FALHOU exclusão de conta: apagou outra barbearia';
    end if;
    raise notice 'OK exclusão de conta apaga todos os dados da barbearia e o usuário';
end $$;

do $$
begin
    -- The erase flag is transaction-local and cleared: guards are back on.
    if public.erasing_barbershop('aaaaaaaa-0000-4000-8000-000000000001') then
        raise exception 'FALHOU marca de exclusão ficou ativa';
    end if;
    raise notice 'OK proteções de histórico voltam a valer depois da exclusão';
end $$;

-- ---------------------------------------------------------------------------
-- Referral links (202612280002): admin only, attribution, payments, erasure.
-- ---------------------------------------------------------------------------
set local role postgres;
insert into public.referral_links (id, code, name, active) values
    ('99999999-0000-4000-8000-000000000001', 'joao-7k2m', 'João', true),
    ('99999999-0000-4000-8000-000000000002', 'velho-7k2m', 'Desativado', false);
insert into auth.users (id, email, raw_user_meta_data) values
    ('33333333-3333-4333-8333-333333333331', 'ref-1@example.test', '{"referral_code": "JOAO-7k2m"}'),
    ('33333333-3333-4333-8333-333333333332', 'ref-2@example.test', '{"referral_code": "velho-7k2m"}'),
    ('33333333-3333-4333-8333-333333333333', 'ref-3@example.test', '{"referral_code": {"a": 1}}');

-- The owner creates the barbershop with the own token, like the API does.
set local role authenticated;
select rls_test.actor('33333333-3333-4333-8333-333333333331');
insert into public.barbershops (user_id, barber_name, name, slug, phone)
values ('33333333-3333-4333-8333-333333333331', 'R1', 'Ref 1', 'ref-1', '+55 85 99999-0001');
select rls_test.actor('33333333-3333-4333-8333-333333333332');
insert into public.barbershops (user_id, barber_name, name, slug, phone)
values ('33333333-3333-4333-8333-333333333332', 'R2', 'Ref 2', 'ref-2', '+55 85 99999-0002');
select rls_test.actor('33333333-3333-4333-8333-333333333333');
insert into public.barbershops (user_id, barber_name, name, slug, phone)
values ('33333333-3333-4333-8333-333333333333', 'R3', 'Ref 3', 'ref-3', '+55 85 99999-0003');

do $$
declare
    v_table text;
    v_call text;
begin
    foreach v_table in array array['referral_links', 'referral_signups', 'referral_payments'] loop
        perform rls_test.expect_blocked('dono lê ' || v_table, format('select * from public.%I', v_table),
            '33333333-3333-4333-8333-333333333331');
        perform rls_test.expect_blocked('dono apaga ' || v_table, format('delete from public.%I', v_table),
            '33333333-3333-4333-8333-333333333331');
    end loop;
    foreach v_call in array array[
        'public.referral_links_summary()',
        'public.referral_link_signups(''99999999-0000-4000-8000-000000000001'')',
        'public.referral_signup_rows(null)',
        'public.referral_reverse_payment(''x'')',
        'public.referral_record_payment(null, ''x'', 1)'
    ] loop
        perform rls_test.expect_blocked('dono chama ' || v_call, 'select ' || v_call, '33333333-3333-4333-8333-333333333331');
    end loop;
    if public.account_export() -> 'referral' ->> 'code' is distinct from 'joao-7k2m' then
        raise exception 'FALHOU exportação sem a origem do cadastro';
    end if;
    raise notice 'OK indicações fechadas para o dono e presentes na exportação';
end $$;

set local role anon;
select rls_test.expect_blocked('anon lê referral_links', 'select * from public.referral_links', null);
select rls_test.expect_blocked('anon chama referral_links_summary', 'select public.referral_links_summary()', null);

set local role service_role;
do $$
declare
    v_link constant uuid := '99999999-0000-4000-8000-000000000001';
    v_shop uuid;
    v_other uuid;
    v_row jsonb;
begin
    select id into v_shop from public.barbershops where slug = 'ref-1';
    select id into v_other from public.barbershops where slug = 'ref-2';
    if (select count(*) from public.referral_signups) <> 1
       or not exists (select 1 from public.referral_signups where barbershop_id = v_shop and link_id = v_link) then
        raise exception 'FALHOU só o cadastro com código ativo é indicação';
    end if;

    v_row := jsonb_path_query_first(public.referral_links_summary(), '$[*] ? (@.code == "joao-7k2m")');
    if (v_row ->> 'signups', v_row ->> 'trial', v_row ->> 'paying') is distinct from ('1', '1', '0') then
        raise exception 'FALHOU resumo no teste grátis: %', v_row;
    end if;

    update public.billing_subscriptions set status = 'active' where barbershop_id = v_shop;
    perform public.referral_record_payment(v_shop, 'pay_ref_1', 35);
    perform public.referral_record_payment(v_shop, 'pay_ref_1', 35);
    perform public.referral_record_payment(v_shop, 'pay_ref_2', 35);
    perform public.referral_record_payment(v_other, 'pay_ref_3', 35);
    v_row := public.referral_link_signups(v_link) -> 0;
    if (v_row ->> 'paid_total')::numeric <> 70 or v_row ->> 'stage' <> 'paying' then
        raise exception 'FALHOU cada cobrança conta uma vez: %', v_row;
    end if;

    perform public.referral_reverse_payment('pay_ref_2');
    v_row := public.referral_link_signups(v_link) -> 0;
    if (v_row ->> 'paid_total')::numeric <> 35 then
        raise exception 'FALHOU estorno não saiu do total: %', v_row;
    end if;
    raise notice 'OK indicação: atribuição, pagamento único e estorno';
end $$;

set local role authenticated;
select rls_test.actor('33333333-3333-4333-8333-333333333331');
select public.account_delete();
set local role postgres;
do $$
declare
    v_row jsonb;
begin
    v_row := public.referral_link_signups('99999999-0000-4000-8000-000000000001') -> 0;
    if (v_row ->> 'paid_total')::numeric <> 35 or v_row ->> 'stage' <> 'canceled'
       or v_row ->> 'barbershop_id' is not null or v_row ->> 'name' is not null
       or exists (select 1 from public.referral_payments) then
        raise exception 'FALHOU conta indicada excluída: %', v_row;
    end if;
    raise notice 'OK conta indicada excluída deixa só o valor';
end $$;

set local role postgres;
-- Nothing is persisted: the whole suite is a transaction that is always
-- rolled back, so it can be rerun against the same local database.
rollback;

\echo 'TODOS OS TESTES DE RLS PASSARAM'
