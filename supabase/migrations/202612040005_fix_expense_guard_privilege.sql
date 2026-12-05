-- Fix: owners could no longer edit a manual expense (Financeiro).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- 202612040003 made finance_protect_stock_expenses() call
-- public.erasing_barbershop() inside `tg_op = 'DELETE' and ...`. The trigger
-- runs as the caller (authenticated) and PostgreSQL checks EXECUTE on that
-- function when the expression is prepared, not only when it is reached, so
-- every UPDATE failed with "permission denied for function erasing_barbershop".
--
-- erasing_barbershop() is only needed for deletes, which only happen inside
-- account_delete() (SECURITY DEFINER; authenticated has no DELETE on
-- expenses). Calling it only on the DELETE branch fixes updates without
-- granting anything new.

create or replace function public.finance_protect_stock_expenses()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    if tg_op = 'DELETE' then
        if public.erasing_barbershop(old.profile_id) then
            return old;
        end if;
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
