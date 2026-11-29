-- Adds the "no_show" (faltou) appointment status.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- The overlap exclusion constraint only applies to status = 'confirmed', so a
-- no-show frees the slot. Restoring a no-show to 'confirmed' may hit that
-- constraint (23P01) when the slot was rebooked; the API reports a conflict.

do $migration$
declare
    v_constraint record;
begin
    for v_constraint in
        select c.conname
          from pg_constraint c
         where c.conrelid = 'public.appointments'::regclass
           and c.contype = 'c'
           and pg_get_constraintdef(c.oid) ilike '%status%'
    loop
        execute format(
            'alter table public.appointments drop constraint %I',
            v_constraint.conname
        );
    end loop;
end;
$migration$;

alter table public.appointments
    add constraint appointments_status_check
    check (status in ('confirmed', 'cancelled', 'no_show'));

do $migration$
begin
    if not exists (
        select 1
          from pg_constraint c
         where c.conrelid = 'public.appointments'::regclass
           and c.conname = 'appointments_status_check'
           and c.contype = 'c'
           and c.convalidated
    ) then
        raise exception 'appointments_status_check precisa existir e estar validada.';
    end if;
end;
$migration$;

comment on column public.appointments.status is
'confirmed: marcado ou atendido; cancelled: cancelado; no_show: cliente faltou.';
