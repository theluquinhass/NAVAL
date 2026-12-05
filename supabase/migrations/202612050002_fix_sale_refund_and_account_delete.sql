-- Fix two SECURITY DEFINER functions that always failed in real use.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- 1. products_refund_sale(): "Devolver venda" always failed with
--    "function max(uuid) does not exist" (42883) once it reached the sum of
--    earlier refunds, so no sale could be returned and stock never came back.
--    The id was not needed: the full-refund branch already re-reads the latest
--    refund. Same behavior otherwise.
--
-- 2. account_delete(): any barbershop that ever recorded a stock entry could
--    not delete its account. Each stock entry creates an expense that points at
--    the movement with ON DELETE RESTRICT, and the movements were deleted
--    before the expenses. Expenses are now deleted first. Same rows otherwise.

create or replace function public.products_refund_sale(
    p_sale_id uuid,
    p_refunded_at timestamptz,
    p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_profile_id uuid := public.products_authenticated_profile_id();
    v_sale public.sales;
    v_payment public.payments;
    v_refund public.payment_refunds;
    v_refunded_amount numeric(12,2);
    v_financially_refunded boolean := false;
    v_restored integer;
    v_result jsonb;
begin
    if p_reason is null or length(btrim(p_reason)) = 0 then
        raise exception 'Informe o motivo da devolução.' using errcode = '22023';
    end if;

    select s.*
      into v_sale
      from public.sales s
     where s.id = p_sale_id
       and s.profile_id = v_profile_id
       for update;

    if v_sale.id is null then
        raise exception 'PRODUCT_SALE_NOT_FOUND' using errcode = 'P0002';
    end if;

    select p.*
      into v_payment
      from public.payments p
     where p.sale_id = v_sale.id
       and p.profile_id = v_profile_id
       for update;

    if v_payment.id is null then
        raise exception 'PRODUCT_SALE_NOT_FOUND' using errcode = 'P0002';
    end if;

    select coalesce(sum(r.amount), 0)
      into v_refunded_amount
      from public.payment_refunds r
     where r.payment_id = v_payment.id
       and r.profile_id = v_profile_id;

    if v_refunded_amount > v_payment.amount then
        raise exception 'REFUND_INVALID' using errcode = '22023';
    end if;

    if v_refunded_amount = v_payment.amount then
        select r.*
          into v_refund
          from public.payment_refunds r
         where r.payment_id = v_payment.id
           and r.profile_id = v_profile_id
         order by r.refunded_at desc, r.created_at desc
         limit 1;
    elsif v_refunded_amount > 0 then
        raise exception 'REFUND_INVALID' using errcode = '22023';
    else
        insert into public.payment_refunds (
            profile_id, payment_id, amount, refunded_at, reason
        ) values (
            v_profile_id, v_payment.id, v_payment.amount, p_refunded_at,
            btrim(p_reason)
        )
        returning * into v_refund;

        v_financially_refunded := true;
    end if;

    if exists (
        select 1
          from public.inventory_movements m
         where m.sale_id = v_sale.id
           and m.profile_id = v_profile_id
           and m.movement_type = 'return'
    ) then
        raise exception 'SALE_ALREADY_RETURNED' using errcode = '22023';
    end if;

    with restored as (
        insert into public.inventory_movements (
            profile_id, product_id, movement_type, direction, quantity,
            sale_id, refund_id, created_by, reason
        )
        select v_profile_id, si.product_id, 'return', 1, si.quantity,
               v_sale.id, v_refund.id, auth.uid(), btrim(p_reason)
          from public.sale_items si
         where si.sale_id = v_sale.id
           and si.profile_id = v_profile_id
        returning quantity
    )
    select coalesce(sum(quantity), 0)::integer into v_restored from restored;

    update public.sales s
       set status = 'refunded'
     where s.id = v_sale.id
       and s.profile_id = v_profile_id
    returning s.* into v_sale;

    select jsonb_build_object(
        'refund', to_jsonb(v_refund),
        'sale', to_jsonb(v_sale),
        'restoredQuantity', v_restored,
        'financiallyRefunded', v_financially_refunded
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.products_refund_sale(uuid, timestamptz, text)
    from public, anon, authenticated;
grant execute on function public.products_refund_sale(uuid, timestamptz, text)
    to authenticated;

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
        -- Stock-entry expenses point at their movement (RESTRICT), so they go
        -- before the movements.
        delete from public.expenses where profile_id = v_profile_id;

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
