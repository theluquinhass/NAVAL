-- Read-only check of migration state.
--
-- This file never inserts, updates or deletes data.
--
-- Some Supabase projects (including the one validated for this repository) do
-- not have `supabase_migrations.schema_migrations`. The main query below
-- therefore compares the schema itself against exact markers left by each
-- migration. It works both when migration history exists and when it does not.
-- The history-based queries are kept commented at the end for projects that do
-- have that table.

with tables_ as (
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind in ('r', 'p')
),
columns_ as (
    select table_name, column_name
      from information_schema.columns
     where table_schema = 'public'
),
constraints_ as (
    select c.relname as tbl, con.conname, pg_get_constraintdef(con.oid) as def
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
),
indexes_ as (
    select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relkind = 'i'
),
policies_ as (
    select tablename, policyname, permissive, roles, qual, with_check
      from pg_policies
     where schemaname = 'public'
),
triggers_ as (
    select c.relname as tbl, t.tgname
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and not t.tgisinternal
),
functions_ as (
    select p.proname,
           pg_get_function_identity_arguments(p.oid) as args,
           pg_get_functiondef(p.oid) as def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
           'normalize_br_phone',
           'schedule_blocks_reject_booked',
           'finance_validate_payment_link',
           'finance_validate_expense_link',
           'finance_validate_tenant_link',
           'replace_barbershop_working_hours',
           'products_record_movement',
           'products_create_product',
           'products_update_product',
           'products_delete_product',
           'products_set_active',
           'products_list_catalog',
           'products_create_sale',
           'products_refund_sale',
           'finance_period_totals',
           'products_finance_period_totals',
           'finance_validate_refund',
           'products_authenticated_profile_id',
           'get_public_busy_times',
           'customer_return_statuses',
           'billing_has_access',
           'billing_owner_status',
           'billing_create_pending_subscription',
           'billing_require_access',
           'billing_caller_has_access',
           'customers_erase',
           'account_export',
           'account_delete',
           'finance_protect_stock_expenses',
           'limit_public_bookings_per_phone',
           'push_subscribe',
           'push_unsubscribe',
           'appointments_reject_blocked'
       )
),
markers as (
    select
        -- 000000000000_baseline.sql
        (select count(*) from tables_
          where relname in ('barbershops', 'services')) = 2
            as m000000000000,

        -- 202611230001_scheduling.sql
        (select count(*) from policies_
          where tablename = 'appointments'
            and policyname in (
                'Owners can create confirmed appointments',
                'Public can create confirmed appointments'
            )) = 2
            as m202611230001,

        -- 202611240001_public_busy_times_by_slug.sql
        exists (
            select 1 from functions_
             where proname = 'get_public_busy_times'
               and args = 'p_slug text, p_date text'
        )
            as m202611240001,

        -- 202611250001_split_appointment_insert_policies.sql
        (select count(*) from policies_
          where tablename = 'appointments'
            and policyname in (
                'Owners can create confirmed appointments',
                'Public can create confirmed appointments'
            )) = 2
            as m202611250001,

        -- 202611250002_customers.sql
        (select count(*) from columns_
          where table_name = 'customers'
            and column_name = 'phone_normalized') = 1
        and exists (select 1 from functions_ where proname = 'normalize_br_phone')
        and (select count(*) from triggers_
              where tbl in ('customers', 'appointments')
                and tgname in ('customers_set_updated_at', 'appointments_attach_customer')) = 2
            as m202611250002,

        -- 202611250003_finance.sql
        (select count(*) from tables_
          where relname in (
              'expense_categories', 'expenses', 'payments', 'payment_refunds'
          )) = 4
            as m202611250003,

        -- 202611250004_performance_indexes.sql
        exists (select 1 from indexes_ where relname = 'barbershops_user_id_idx')
            as m202611250004,

        -- 202611250005_profile_slug_unique.sql
        exists (
            select 1 from constraints_
             where tbl = 'barbershops' and conname = 'barbershops_slug_key'
        )
            as m202611250005,

        -- 202611250006_barbershop_owner_update_policy.sql
        exists (
            select 1 from policies_
             where tablename = 'barbershops'
               and policyname = 'Owners can update their barbershop'
        )
            as m202611250006,

        -- 202611250007_finance_tenant_trigger_fix.sql
        exists (select 1 from functions_ where proname = 'finance_validate_payment_link')
        and exists (select 1 from functions_ where proname = 'finance_validate_expense_link')
        and not exists (select 1 from functions_ where proname = 'finance_validate_tenant_link')
        and (select count(*) from triggers_
              where tbl in ('payments', 'expenses')
                and tgname in ('payments_validate_tenant_link', 'expenses_validate_tenant_link')) = 2
            as m202611250007,

        -- 202611250008_barber_name.sql
        exists (
            select 1 from constraints_
             where tbl = 'barbershops' and conname = 'barbershops_barber_name_check'
        )
            as m202611250008,

        -- 202611250009_multiple_working_periods.sql
        exists (
            select 1 from columns_
             where table_name = 'barbershop_working_hours'
               and column_name = 'period_index'
        )
        and (select count(*) from constraints_
              where tbl = 'barbershop_working_hours'
                and conname in (
                    'barbershop_working_hours_profile_day_period_key',
                    'barbershop_working_hours_period_index_check',
                    'barbershop_working_hours_no_overlap_excl'
                )) = 3
        and exists (select 1 from functions_ where proname = 'replace_barbershop_working_hours')
            as m202611250009,

        -- 202611250010_products_inventory_sales.sql
        (select count(*) from tables_
          where relname in ('products', 'sales', 'sale_items', 'inventory_movements')) = 4
            as m202611250010,

        -- 202611250011_product_sales_functions.sql
        (select count(*) from columns_
          where table_name = 'payments'
            and column_name in ('source_type', 'sale_id')) = 2
        and (select count(*) from functions_
              where proname in (
                  'products_create_product',
                  'products_update_product',
                  'products_delete_product',
                  'products_set_active',
                  'products_list_catalog',
                  'products_create_sale',
                  'products_refund_sale'
              )) = 7
            as m202611250011,

        -- 202611250012_stock_entry_expenses.sql
        (select count(*) from columns_
          where table_name = 'expenses'
            and column_name in ('source_type', 'inventory_movement_id')) = 2
        and exists (
            select 1 from triggers_
             where tbl = 'expenses' and tgname = 'expenses_validate_stock_expense_link'
        )
        and exists (
            select 1 from functions_
             where proname = 'products_record_movement'
               and args like '%p_direction smallint%'
        )
            as m202611250012,

        -- 202611250013_barbershop_sells_products.sql
        exists (
            select 1 from columns_
             where table_name = 'barbershops' and column_name = 'sells_products'
        )
            as m202611250013,

        -- 202611250014_finance_safety.sql
        (select count(*) from columns_
          where column_name = 'idempotency_key'
            and table_name in ('payments', 'payment_refunds')) = 2
        and (select count(*) from functions_
              where proname in ('finance_period_totals', 'products_finance_period_totals')) = 2
        and exists (
            select 1 from functions_
             where proname = 'finance_validate_refund'
               and def ilike '%pg_advisory_xact_lock%'
               and def ilike '%product_sale%'
        )
            as m202611250014,

        -- 202611250015_product_safety.sql
        exists (
            select 1 from functions_
             where proname = 'products_authenticated_profile_id'
               and def ilike '%into strict%'
               and def ilike '%BARBERSHOP_AMBIGUOUS%'
        )
        and exists (
            select 1 from functions_
             where proname = 'products_create_sale'
               and def ilike '%pg_advisory_xact_lock%'
        )
        and exists (
            select 1 from constraints_
             where conname = 'inventory_movements_corrected_fkey'
        )
        and not exists (
            select 1 from constraints_ where conname = 'payments_sale_id_fkey'
        )
        and not exists (
            select 1 from functions_
             where proname = 'get_public_busy_times'
               and args like 'p_profile_id uuid%'
        )
            as m202611250015,

        -- 202611290001_appointment_no_show.sql
        exists (
            select 1 from constraints_
             where tbl = 'appointments'
               and conname = 'appointments_status_check'
               and def ilike '%no_show%'
        )
            as m202611290001,

        -- 202611290002_customer_return_reminders.sql
        exists (select 1 from tables_ where relname = 'customer_reminders')
        and (select count(*) from columns_
              where (table_name = 'barbershops'
                     and column_name in ('return_interval_days', 'reminder_template'))
                 or (table_name = 'customers' and column_name = 'reminders_opt_out')) = 3
        and exists (select 1 from functions_ where proname = 'customer_return_statuses')
            as m202611290002,

        -- 202611290003_revoke_rls_auto_enable_execute.sql
        -- (the platform function may not exist; then there is nothing to revoke)
        case
            when to_regprocedure('public.rls_auto_enable()') is null then true
            else not has_function_privilege('anon', 'public.rls_auto_enable()', 'execute')
             and not has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute')
        end
            as m202611290003,

        -- 202611290004_billing_subscriptions.sql
        (select count(*) from tables_
          where relname in ('billing_subscriptions', 'billing_events')) = 2
        and (select count(*) from functions_
              where proname in ('billing_has_access', 'billing_owner_status',
                                'billing_create_pending_subscription')) = 3
        and exists (
            select 1 from triggers_
             where tbl = 'barbershops' and tgname = 'barbershops_create_billing_subscription'
        )
        and exists (
            select 1 from policies_
             where tablename = 'appointments'
               and policyname = 'Public can create confirmed appointments'
               and with_check ilike '%billing_has_access%'
        )
            as m202611290004,

        -- 202611290005_grant_billing_to_service_role.sql
        has_table_privilege('service_role', 'public.billing_subscriptions', 'select')
        and has_table_privilege('service_role', 'public.billing_subscriptions', 'update')
        and has_table_privilege('service_role', 'public.billing_events', 'select')
        and has_table_privilege('service_role', 'public.billing_events', 'insert')
            as m202611290005,

        -- 202611290006_billing_checkout_reactivation.sql
        exists (
            select 1 from columns_
             where table_name = 'billing_subscriptions' and column_name = 'asaas_checkout_id'
        )
            as m202611290006,

        -- 202611290007_grant_barbershops_read_to_service_role.sql
        has_table_privilege('service_role', 'public.barbershops', 'select')
            as m202611290007,

        -- 202611300001_subscription_enforcement.sql
        (select count(*) from policies_
          where policyname = 'Subscription required for panel data'
            and permissive = 'RESTRICTIVE'
            and roles = array['authenticated']::name[]
            and qual ilike '%billing_caller_has_access%'
            and with_check ilike '%billing_caller_has_access%'
            and tablename in (
                'services', 'barbershop_working_hours', 'appointments', 'customers',
                'customer_reminders', 'payments', 'payment_refunds', 'expenses',
                'expense_categories', 'products', 'inventory_movements', 'sales',
                'sale_items'
            )) = 13
        and not exists (
            select 1 from policies_
             where policyname = 'Subscription required for panel data'
               and tablename in ('barbershops', 'billing_subscriptions', 'billing_events')
        )
        and exists (
            select 1 from functions_
             where proname = 'billing_require_access' and def ilike '%PT402%'
        )
        and exists (select 1 from functions_ where proname = 'billing_caller_has_access')
        and case
                when to_regprocedure('public.billing_require_access(uuid)') is null then false
                else not has_function_privilege('authenticated', 'public.billing_require_access(uuid)', 'execute')
            end
        and (select count(*) from functions_
              where proname in ('products_authenticated_profile_id',
                                'finance_period_totals',
                                'products_finance_period_totals')
                and def ilike '%billing_require_access%') = 3
        and (select count(*) from constraints_
              where tbl = 'appointments'
                and conname in ('appointments_customer_name_length_check',
                                'appointments_customer_phone_length_check')) = 2
        and not exists (
            select 1 from functions_
             where proname = 'get_public_busy_times'
               and args like 'p_profile_id uuid%'
        )
            as m202611300001,

        -- 202612010001_revoke_api_table_maintenance_privileges.sql
        not exists (
            select 1 from information_schema.role_table_grants
             where table_schema = 'public'
               and grantee in ('anon', 'authenticated')
               and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')
        )
            as m202612010001,

        -- 202612020001_billing_trial.sql
        (select count(*) from constraints_
          where tbl = 'billing_subscriptions'
            and conname = 'billing_subscriptions_status_check'
            and def ilike '%trial%') = 1
        and (select count(*) from functions_
              where proname = 'billing_has_access'
                and def ilike '%trial%') = 1
        and exists (select 1 from columns_
                     where table_name = 'billing_events' and column_name = 'barbershop_id')
            as m202612020001,

        -- 202612030001_canonical_br_phone.sql
        (select count(*) from functions_
          where proname = 'normalize_br_phone'
            and def ilike '%between ''6'' and ''9''%') = 1
        and exists (select 1 from pg_trigger
                     where tgname = 'customers_complete_phone'
                       and tgrelid = 'public.customers'::regclass)
            as m202612030001,

        -- 202612030002_public_booking_phone_limit.sql
        exists (select 1 from pg_trigger
                 where tgname = 'appointments_limit_public_per_phone'
                   and tgrelid = 'public.appointments'::regclass)
            as m202612030002,

        -- 202612040001_booking_notifications.sql
        exists (select 1 from columns_ where table_name = 'appointments' and column_name = 'source')
        and exists (select 1 from columns_ where table_name = 'barbershops' and column_name = 'notify_booking_email')
        and exists (select 1 from columns_ where table_name = 'barbershops' and column_name = 'notify_booking_sound')
        and exists (select 1 from pg_trigger
                     where tgname = 'appointments_set_source'
                       and tgrelid = 'public.appointments'::regclass)
            as m202612040001,

        -- 202612040002_reminder_opt_out_log.sql
        exists (select 1 from columns_
                 where table_name = 'customers' and column_name = 'reminders_opt_out_at')
        and exists (select 1 from pg_trigger
                     where tgname = 'customers_record_opt_out'
                       and tgrelid = 'public.customers'::regclass)
            as m202612040002,

        -- 202612040003_data_subject_rights.sql
        (select count(*) from functions_
          where proname in ('customers_erase', 'account_export', 'account_delete')) = 3
        and (select count(*) from functions_
              where proname = 'finance_protect_stock_expenses'
                and def ilike '%erasing_barbershop%') = 1
            as m202612040003,

        -- 202612040004_legal_acceptances.sql
        (select count(*) from tables_ where relname = 'legal_acceptances') = 1
            as m202612040004,

        -- 202612040005_fix_expense_guard_privilege.sql
        (select count(*) from functions_
          where proname = 'finance_protect_stock_expenses'
            and def ilike '%if tg_op = ''DELETE'' then%if public.erasing_barbershop%') = 1
            as m202612040005,

        -- 202612050001_public_booking_guardrails.sql
        (select count(*) from functions_
          where proname = 'limit_public_bookings_per_phone'
            and def ilike '%PT430%') = 1
            as m202612050001,

        -- 202612050002_fix_sale_refund_and_account_delete.sql
        (select count(*) from functions_
          where proname = 'products_refund_sale'
            and def not ilike '%max(r.id)%') = 1
        and (select count(*) from functions_
              where proname = 'account_delete'
                and position('delete from public.expenses' in def)
                    < position('delete from public.inventory_movements' in def)) = 1
            as m202612050002,

        -- 202612080001_signup_free_trial.sql
        (select count(*) from functions_
          where proname = 'billing_create_pending_subscription'
            and def ilike '%v_trial_days%') = 1
            as m202612080001,

        -- 202612080002_billing_plans.sql
        (select count(*) from columns_
          where table_name = 'billing_subscriptions'
            and column_name = 'plan') = 1
        and (select count(*) from constraints_
              where tbl = 'billing_subscriptions'
                and conname = 'billing_subscriptions_plan_check') = 1
            as m202612080002,

        -- 202612080003_signup_trial_exact_30_days.sql
        (select count(*) from functions_
          where proname = 'billing_create_pending_subscription'
            and def ilike '%v_trial_days - 1%') = 1
            as m202612080003,

        -- 202612110001_push_subscriptions.sql
        (select count(*) from tables_ where relname = 'push_subscriptions') = 1
        and (select count(*) from functions_ where proname in ('push_subscribe', 'push_unsubscribe')) = 2
            as m202612110001,

        -- 202612130001_checkout_created_at.sql
        exists (select 1 from columns_
                 where table_name = 'billing_subscriptions' and column_name = 'asaas_checkout_created_at')
            as m202612130001,

        -- 202612130002_push_service_role_grant.sql
        has_table_privilege('service_role', 'public.push_subscriptions', 'select')
        and has_table_privilege('service_role', 'public.push_subscriptions', 'delete')
            as m202612130002,

        -- 202612140001_schedule_blocks.sql
        (select count(*) from tables_ where relname = 'schedule_blocks') = 1
        and (select count(*) from functions_
              where proname = 'get_public_busy_times'
                and def ilike '%schedule_blocks%') = 1
            as m202612140001,

        -- 202612140002_blocks_started_and_movement_dates.sql
        exists (select 1 from columns_
                 where table_name = 'inventory_movements' and column_name = 'occurred_at')
        and (select count(*) from functions_
              where proname = 'appointments_reject_blocked'
                and def ilike '%starts_at <= pg_catalog.now()%') = 1
            as m202612140002,

        -- 202612150001_export_schedule_blocks.sql
        (select count(*) from functions_
          where proname = 'account_export'
            and def ilike '%schedule_blocks%') = 1
            as m202612150001,

        -- 202612170001_booking_page.sql
        to_regclass('public.booking_page_settings') is not null
        and to_regclass('public.booking_page_images') is not null
        and to_regprocedure('public.get_public_booking_page(text)') is not null
        and to_regprocedure('public.get_public_booking_image(text, text)') is not null
        and (select count(*) from functions_
              where proname = 'account_export'
                and def ilike '%booking_page_images%') = 1
            as m202612170001,

        -- 202612240001_expense_idempotency.sql
        exists (
            select 1 from columns_
             where table_name = 'expenses' and column_name = 'idempotency_key'
        )
            as m202612240001,

        -- 202612280001_stock_movement_idempotency.sql
        exists (
            select 1 from columns_
             where table_name = 'inventory_movements' and column_name = 'idempotency_key'
        )
        and exists (
            select 1 from functions_
             where proname = 'products_record_movement'
               and args like '%p_idempotency_key text%'
        )
            as m202612280001,

        -- 202612280002_referral_links.sql
        to_regclass('public.referral_links') is not null
        and to_regclass('public.referral_signups') is not null
        and to_regclass('public.referral_payments') is not null
        and to_regprocedure('public.referral_links_summary()') is not null
        and (select count(*) from functions_
              where proname = 'account_export'
                and def ilike '%referral_signups%') = 1
            as m202612280002,

        -- 202612310001_schedule_block_owner_check.sql
        (select count(*) from functions_
          where proname = 'schedule_blocks_reject_booked'
            and def ilike '%v_caller%') = 1
            as m202612310001
),
expected(version, file_name, applied) as (
    select * from (values
        ('000000000000', '000000000000_baseline.sql', (select m000000000000 from markers)),
        ('202611230001', '202611230001_scheduling.sql', (select m202611230001 from markers)),
        ('202611240001', '202611240001_public_busy_times_by_slug.sql', (select m202611240001 from markers)),
        ('202611250001', '202611250001_split_appointment_insert_policies.sql', (select m202611250001 from markers)),
        ('202611250002', '202611250002_customers.sql', (select m202611250002 from markers)),
        ('202611250003', '202611250003_finance.sql', (select m202611250003 from markers)),
        ('202611250004', '202611250004_performance_indexes.sql', (select m202611250004 from markers)),
        ('202611250005', '202611250005_profile_slug_unique.sql', (select m202611250005 from markers)),
        ('202611250006', '202611250006_barbershop_owner_update_policy.sql', (select m202611250006 from markers)),
        ('202611250007', '202611250007_finance_tenant_trigger_fix.sql', (select m202611250007 from markers)),
        ('202611250008', '202611250008_barber_name.sql', (select m202611250008 from markers)),
        ('202611250009', '202611250009_multiple_working_periods.sql', (select m202611250009 from markers)),
        ('202611250010', '202611250010_products_inventory_sales.sql', (select m202611250010 from markers)),
        ('202611250011', '202611250011_product_sales_functions.sql', (select m202611250011 from markers)),
        ('202611250012', '202611250012_stock_entry_expenses.sql', (select m202611250012 from markers)),
        ('202611250013', '202611250013_barbershop_sells_products.sql', (select m202611250013 from markers)),
        ('202611250014', '202611250014_finance_safety.sql', (select m202611250014 from markers)),
        ('202611250015', '202611250015_product_safety.sql', (select m202611250015 from markers)),
        ('202611290001', '202611290001_appointment_no_show.sql', (select m202611290001 from markers)),
        ('202611290002', '202611290002_customer_return_reminders.sql', (select m202611290002 from markers)),
        ('202611290003', '202611290003_revoke_rls_auto_enable_execute.sql', (select m202611290003 from markers)),
        ('202611290004', '202611290004_billing_subscriptions.sql', (select m202611290004 from markers)),
        ('202611290005', '202611290005_grant_billing_to_service_role.sql', (select m202611290005 from markers)),
        ('202611290006', '202611290006_billing_checkout_reactivation.sql', (select m202611290006 from markers)),
        ('202611290007', '202611290007_grant_barbershops_read_to_service_role.sql', (select m202611290007 from markers)),
        ('202611300001', '202611300001_subscription_enforcement.sql', (select m202611300001 from markers)),
        ('202612010001', '202612010001_revoke_api_table_maintenance_privileges.sql', (select m202612010001 from markers)),
        ('202612020001', '202612020001_billing_trial.sql', (select m202612020001 from markers)),
        ('202612030001', '202612030001_canonical_br_phone.sql', (select m202612030001 from markers)),
        ('202612030002', '202612030002_public_booking_phone_limit.sql', (select m202612030002 from markers)),
        ('202612040001', '202612040001_booking_notifications.sql', (select m202612040001 from markers)),
        ('202612040002', '202612040002_reminder_opt_out_log.sql', (select m202612040002 from markers)),
        ('202612040003', '202612040003_data_subject_rights.sql', (select m202612040003 from markers)),
        ('202612040004', '202612040004_legal_acceptances.sql', (select m202612040004 from markers)),
        ('202612040005', '202612040005_fix_expense_guard_privilege.sql', (select m202612040005 from markers)),
        ('202612050001', '202612050001_public_booking_guardrails.sql', (select m202612050001 from markers)),
        ('202612050002', '202612050002_fix_sale_refund_and_account_delete.sql', (select m202612050002 from markers)),
        ('202612080001', '202612080001_signup_free_trial.sql', (select m202612080001 from markers)),
        ('202612080002', '202612080002_billing_plans.sql', (select m202612080002 from markers)),
        ('202612080003', '202612080003_signup_trial_exact_30_days.sql', (select m202612080003 from markers)),
        ('202612110001', '202612110001_push_subscriptions.sql', (select m202612110001 from markers)),
        ('202612130001', '202612130001_checkout_created_at.sql', (select m202612130001 from markers)),
        ('202612130002', '202612130002_push_service_role_grant.sql', (select m202612130002 from markers)),
        ('202612140001', '202612140001_schedule_blocks.sql', (select m202612140001 from markers)),
        ('202612140002', '202612140002_blocks_started_and_movement_dates.sql', (select m202612140002 from markers)),
        ('202612150001', '202612150001_export_schedule_blocks.sql', (select m202612150001 from markers)),
        ('202612170001', '202612170001_booking_page.sql', (select m202612170001 from markers)),
        ('202612240001', '202612240001_expense_idempotency.sql', (select m202612240001 from markers)),
        ('202612280001', '202612280001_stock_movement_idempotency.sql', (select m202612280001 from markers)),
        ('202612280002', '202612280002_referral_links.sql', (select m202612280002 from markers)),
        ('202612310001', '202612310001_schedule_block_owner_check.sql', (select m202612310001 from markers))
    ) as v(version, file_name, applied)
)
select
    version,
    file_name,
    case when applied then 'APLICADA' else 'PENDENTE' end as status
  from expected
 order by version;

-- Preflight for 202611250002_customers.sql: that migration is intentionally
-- fail-closed and compares exact constraint names, defaults and the generated
-- column expression. Run these read-only queries before applying it to a
-- database that was created outside this repository; if any value differs,
-- review the difference instead of forcing the migration.
--
-- select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--  where conrelid = 'public.customers'::regclass
--    and conname in ('customers_name_check', 'customers_phone_check');
--
-- select column_name, column_default, generation_expression
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'customers'
--    and column_name in ('created_at', 'updated_at', 'phone_normalized');

-- Optional history-based checks. Uncomment only when
-- `supabase_migrations.schema_migrations` exists in the target database.
--
-- select e.version, e.file_name,
--        case when a.version is null then 'PENDENTE' else 'APLICADA' end as status,
--        a.applied_at
--   from expected e
--   left join supabase_migrations.schema_migrations a on a.version = e.version
--  order by e.version;
--
-- select version, applied_at
--   from supabase_migrations.schema_migrations
--  order by version;
--
-- select a.version, a.applied_at
--   from supabase_migrations.schema_migrations a
--   left join expected e on e.version = a.version
--  where e.version is null
--  order by a.version;
