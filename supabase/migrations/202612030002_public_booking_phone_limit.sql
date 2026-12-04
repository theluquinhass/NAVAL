-- Anti-spam for the public booking link: at most 3 future confirmed bookings
-- per phone and barbershop. Any variant of the number counts (normalized with
-- 202612030001). Only the public role (anon) is limited; the owner can still
-- book the same customer from the dashboard.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Refusal: SQLSTATE PT429, which the API answers as 429 BOOKING_LIMIT_REACHED.

create or replace function public.limit_public_bookings_per_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_max_future_bookings constant integer := 3;
    v_phone text;
    v_count integer;
begin
    -- SECURITY DEFINER changes current_user, not the "role" setting that the
    -- API (PostgREST) sets per request, so this still sees the caller.
    if coalesce(pg_catalog.current_setting('role', true), '') <> 'anon' then
        return new;
    end if;
    if new.status is distinct from 'confirmed' then
        return new;
    end if;

    v_phone := public.normalize_br_phone(
        public.br_phone_with_area(new.customer_phone, public.barbershop_area_code(new.profile_id))
    );
    if v_phone is null then
        return new;
    end if;

    select count(*) into v_count
      from public.appointments a
      join public.customers c on c.id = a.customer_id
     where a.profile_id = new.profile_id
       and c.profile_id = new.profile_id
       and c.phone_normalized = v_phone
       and a.status = 'confirmed'
       and a.starts_at > pg_catalog.now();

    if v_count >= v_max_future_bookings then
        raise exception 'Este telefone já tem % agendamentos marcados nesta barbearia.', v_max_future_bookings
            using errcode = 'PT429';
    end if;

    return new;
end;
$function$;

-- Runs after appointments_attach_customer (BEFORE triggers fire in name order).
drop trigger if exists appointments_limit_public_per_phone on public.appointments;
create trigger appointments_limit_public_per_phone
before insert on public.appointments
for each row
execute function public.limit_public_bookings_per_phone();

revoke all on function public.limit_public_bookings_per_phone() from public, anon, authenticated;
