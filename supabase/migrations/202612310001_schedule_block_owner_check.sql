-- Schedule blocks: do not answer about another barbershop's agenda.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- A before-insert trigger runs before the RLS check, and this one is security
-- definer: an owner trying to block another barbershop's time got PT409 when a
-- customer was booked there and 42501 when not, and also held that
-- barbershop's schedule lock. For a caller who is not the owner the trigger
-- now leaves without looking, and RLS refuses the row (42501) either way.
-- Without a JWT (maintenance as postgres) the booked check still applies.

create or replace function public.schedule_blocks_reject_booked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_caller uuid := auth.uid();
begin
    if v_caller is not null and not exists (
        select 1 from public.barbershops b
         where b.id = new.profile_id
           and b.user_id = v_caller
    ) then
        return new;
    end if;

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
