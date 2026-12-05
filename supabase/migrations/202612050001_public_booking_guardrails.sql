-- Guardrails for bookings made through the public link (role anon).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- The publishable key is public, so anyone can insert into appointments
-- straight through the database API, skipping the Express checks (rate limit
-- per IP, honeypot, required DDD). The RLS policy already requires a future
-- slot inside the working hours; this trigger adds, for anon only:
--   * at most 90 days ahead (same horizon as get_public_busy_times), so nobody
--     books years ahead to block a real customer's phone limit;
--   * a valid phone (an invalid one used to skip the per-phone limit);
--   * at most 20 link bookings per barbershop every 10 minutes (PT430), so a
--     script cannot fill a whole agenda;
--   * the existing limit of 3 future bookings per phone (PT429).
-- The owner (authenticated, dashboard) is not affected.

create or replace function public.limit_public_bookings_per_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_max_future_bookings constant integer := 3;
    v_max_days_ahead constant integer := 90;
    v_burst_limit constant integer := 20;
    v_burst_window constant interval := interval '10 minutes';
    v_today date := (pg_catalog.now() at time zone 'America/Fortaleza')::date;
    v_phone text;
    v_count integer;
begin
    -- SECURITY DEFINER changes current_user, not the "role" setting that the
    -- API (PostgREST) sets per request, so this still sees the caller.
    if coalesce(pg_catalog.current_setting('role', true), '') <> 'anon' then
        return new;
    end if;

    if (new.starts_at at time zone 'America/Fortaleza')::date > v_today + v_max_days_ahead then
        raise exception 'Escolha um horário nos próximos % dias.', v_max_days_ahead
            using errcode = '22023';
    end if;

    v_phone := public.normalize_br_phone(
        public.br_phone_with_area(new.customer_phone, public.barbershop_area_code(new.profile_id))
    );
    if v_phone is null then
        raise exception 'Informe um telefone válido, com DDD.'
            using errcode = '22023';
    end if;

    select count(*) into v_count
      from public.appointments a
     where a.profile_id = new.profile_id
       and a.source = 'public'
       and a.created_at > pg_catalog.now() - v_burst_window;
    if v_count >= v_burst_limit then
        raise exception 'Muitos agendamentos nesta barbearia agora. Tente novamente em alguns minutos.'
            using errcode = 'PT430';
    end if;

    if new.status is distinct from 'confirmed' then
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

revoke all on function public.limit_public_bookings_per_phone() from public, anon, authenticated;
