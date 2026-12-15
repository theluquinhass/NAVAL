-- Review fixes for 202612140001 and the stock movement list.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
--   * Blocks only guard time that has not started yet. An appointment that
--     already started (served, in progress or marked no-show) no longer stops
--     the owner from closing the rest of the day, and undoing a no-show under
--     a block is allowed again. Such an appointment cannot be cancelled anyway
--     (APPOINTMENT_ALREADY_STARTED), so blocking on it left no way out.
--   * inventory_movements.occurred_at: the date the movement happened (refund
--     date, sale date, else the insert time), so the list can be paged by it.
--     Sales and refunds never change their date, so it is set once on insert.

create or replace function public.schedule_blocks_reject_booked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
    perform public.schedule_lock(new.profile_id);
    if exists (
        select 1 from public.appointments a
         where a.profile_id = new.profile_id
           and a.status = 'confirmed'
           and a.starts_at > pg_catalog.now()
           and a.starts_at < new.ends_at
           and a.ends_at > new.starts_at
    ) then
        raise exception 'Já existe cliente marcado nesse intervalo.'
            using errcode = 'PT409';
    end if;
    return new;
end;
$function$;

revoke all on function public.schedule_blocks_reject_booked() from public, anon, authenticated;

create or replace function public.appointments_reject_blocked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
    if new.status is distinct from 'confirmed' then
        return new;
    end if;
    if new.starts_at <= pg_catalog.now() then
        return new;
    end if;
    if tg_op = 'UPDATE'
       and old.status = 'confirmed'
       and old.starts_at = new.starts_at
       and old.ends_at = new.ends_at then
        return new;
    end if;

    perform public.schedule_lock(new.profile_id);
    if exists (
        select 1 from public.schedule_blocks sb
         where sb.profile_id = new.profile_id
           and sb.starts_at < new.ends_at
           and sb.ends_at > new.starts_at
    ) then
        raise exception 'Horário bloqueado na agenda.'
            using errcode = 'PT409';
    end if;
    return new;
end;
$function$;

revoke all on function public.appointments_reject_blocked() from public, anon, authenticated;

alter table public.inventory_movements
    add column if not exists occurred_at timestamptz;

update public.inventory_movements m
   set occurred_at = coalesce(
           (select r.refunded_at from public.payment_refunds r
             where r.id = m.refund_id and r.profile_id = m.profile_id),
           (select s.sold_at from public.sales s
             where s.id = m.sale_id and s.profile_id = m.profile_id),
           m.created_at
       )
 where m.occurred_at is null;

create or replace function public.inventory_movements_set_occurred_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
    new.occurred_at := coalesce(
        (select r.refunded_at from public.payment_refunds r
          where r.id = new.refund_id and r.profile_id = new.profile_id),
        (select s.sold_at from public.sales s
          where s.id = new.sale_id and s.profile_id = new.profile_id),
        new.created_at,
        pg_catalog.now()
    );
    return new;
end;
$function$;

revoke all on function public.inventory_movements_set_occurred_at() from public, anon, authenticated;

drop trigger if exists inventory_movements_set_occurred_at on public.inventory_movements;
create trigger inventory_movements_set_occurred_at
    before insert on public.inventory_movements
    for each row execute function public.inventory_movements_set_occurred_at();

alter table public.inventory_movements
    alter column occurred_at set not null;

create index if not exists inventory_movements_profile_occurred_at_idx
    on public.inventory_movements (profile_id, occurred_at desc, created_at desc);
