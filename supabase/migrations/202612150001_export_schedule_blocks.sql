-- The owner's data export (LGPD art. 18) also lists the schedule blocks
-- (202612140001), with the reason the owner wrote. Same function as
-- 202612110001 plus the 'schedule_blocks' key.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.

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
        -- Push devices: address and browser, without the encryption keys.
        'push_devices', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', t.endpoint, 'user_agent', t.user_agent, 'created_at', t.created_at) order by t.created_at), '[]')
                           from public.push_subscriptions t where t.profile_id = v_profile_id and t.user_id = v_user_id)
    ) into v_result;

    return v_result;
end;
$function$;

revoke all on function public.account_export() from public, anon, authenticated;
grant execute on function public.account_export() to authenticated;
