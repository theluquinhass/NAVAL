-- Data subject rights (LGPD, art. 18) and the end of the contract (art. 16;
-- Marco Civil, art. 7º, X):
--   * customers_erase(): the owner (controller) erases one customer on request.
--     Past appointments stay in the agenda and finance, without name or phone.
--   * account_export(): everything the owner's barbershop holds, as JSON
--     (portability, art. 18, V). Works for blocked owners too.
--   * account_delete(): erases the owner's account and every row of their
--     barbershop, then the auth user. The backend stops the Asaas
--     subscription first. Fiscal records stay with Asaas; access records stay
--     in the API log for 6 months (Marco Civil, art. 15).
-- None of them depends on an active subscription: rights do not.
-- Keep transaction control out of this file.

-- ---------------------------------------------------------------------------
-- 1. Erase one customer.
-- ---------------------------------------------------------------------------

create or replace function public.customers_erase(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_profile_id uuid;
    v_phone_normalized text;
begin
    select b.id into v_profile_id
      from public.barbershops b
     where b.user_id = (select auth.uid());
    if v_profile_id is null then
        raise exception 'BARBERSHOP_NOT_FOUND' using errcode = 'P0002';
    end if;

    select c.phone_normalized into v_phone_normalized
      from public.customers c
     where c.id = p_customer_id and c.profile_id = v_profile_id;
    if not found then
        raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002';
    end if;

    -- Appointments keep date, service and payments; the person is removed.
    -- Older rows may not be linked by customer_id, so the phone also matches.
    update public.appointments a
       set customer_name = 'Cliente removido',
           customer_phone = 'removido',
           customer_id = null
     where a.profile_id = v_profile_id
       and (a.customer_id = p_customer_id
            or (v_phone_normalized is not null
                and public.normalize_br_phone(a.customer_phone) = v_phone_normalized));

    -- Cascades to customer_reminders and customer_opt_out_events.
    delete from public.customers c
     where c.id = p_customer_id and c.profile_id = v_profile_id;
end;
$function$;

revoke all on function public.customers_erase(uuid) from public, anon, authenticated;
grant execute on function public.customers_erase(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Export everything of the caller's barbershop.
-- ---------------------------------------------------------------------------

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
        'sale_items', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from public.sale_items t where t.profile_id = v_profile_id)
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.account_export() from public, anon, authenticated;
grant execute on function public.account_export() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Delete the caller's account and all of its barbershop data.
-- ---------------------------------------------------------------------------

-- The history guards below keep stock expenses and products with history from
-- being deleted one by one. account_delete() sets this flag (transaction-local)
-- for the barbershop it is erasing; nothing else can set it through the API.
create or replace function public.erasing_barbershop(p_profile_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $function$
    select coalesce(current_setting('naval.erasing_barbershop', true), '') = p_profile_id::text
$function$;

revoke all on function public.erasing_barbershop(uuid) from public, anon, authenticated;

create or replace function public.finance_protect_stock_expenses()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    if tg_op = 'DELETE' and public.erasing_barbershop(old.profile_id) then
        return old;
    end if;

    if old.source_type <> 'manual'
       or (tg_op = 'UPDATE' and new.source_type <> 'manual') then
        raise exception 'Despesa gerada por entrada de estoque não pode ser alterada.'
            using errcode = '22023';
    end if;

    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$function$;

revoke all on function public.finance_protect_stock_expenses() from public, anon, authenticated;

create or replace function public.products_prevent_delete_with_history()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    if public.erasing_barbershop(old.profile_id) then
        return old;
    end if;

    if exists (select 1 from public.inventory_movements where product_id = old.id)
       or exists (select 1 from public.sale_items where product_id = old.id) then
        raise exception 'Produto com histórico não pode ser excluído. Desative-o.'
            using errcode = '22023';
    end if;

    return old;
end;
$function$;

revoke all on function public.products_prevent_delete_with_history() from public, anon, authenticated;

create or replace function public.account_delete()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_user_id uuid := (select auth.uid());
    v_profile_id uuid;
    v_deleted integer;
begin
    if v_user_id is null then
        raise exception 'NOT_AUTHENTICATED' using errcode = '42501';
    end if;

    select b.id into v_profile_id from public.barbershops b where b.user_id = v_user_id;

    if v_profile_id is not null then
        perform set_config('naval.erasing_barbershop', v_profile_id::text, true);

        -- Children before parents: several history FKs are RESTRICT.
        -- Corrections point at earlier movements, so delete the leaves first.
        loop
            delete from public.inventory_movements m
             where m.profile_id = v_profile_id
               and not exists (
                   select 1 from public.inventory_movements c
                    where c.profile_id = v_profile_id and c.corrected_movement_id = m.id
               );
            get diagnostics v_deleted = row_count;
            exit when v_deleted = 0;
        end loop;

        delete from public.expenses where profile_id = v_profile_id;
        delete from public.payment_refunds where profile_id = v_profile_id;
        delete from public.payments where profile_id = v_profile_id;
        delete from public.sale_items where profile_id = v_profile_id;
        delete from public.sales where profile_id = v_profile_id;
        delete from public.products where profile_id = v_profile_id;
        delete from public.expense_categories where profile_id = v_profile_id;
        delete from public.customer_opt_out_events where profile_id = v_profile_id;
        delete from public.customer_reminders where profile_id = v_profile_id;
        delete from public.appointments where profile_id = v_profile_id;
        delete from public.customers where profile_id = v_profile_id;
        delete from public.services where profile_id = v_profile_id;
        delete from public.barbershop_working_hours where profile_id = v_profile_id;
        delete from public.billing_events where barbershop_id = v_profile_id;
        delete from public.billing_subscriptions where barbershop_id = v_profile_id;
        delete from public.barbershops where id = v_profile_id;

        perform set_config('naval.erasing_barbershop', '', true);
    end if;

    delete from auth.users where id = v_user_id;
end;
$function$;

revoke all on function public.account_delete() from public, anon, authenticated;
grant execute on function public.account_delete() to authenticated;
