-- New-booking notifications for the owner (dashboard notice + e-mail).
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
--   * appointments.source: 'public' when the customer booked through the link
--     (API role anon), 'owner' when booked from the dashboard. Set by a
--     trigger from the caller's role and never changed afterwards, so it
--     cannot be forged. Existing rows stay 'owner' (only new bookings notify).
--   * barbershops.notify_booking_email / notify_booking_sound: owner's
--     preferences, on by default (owner-only through the existing policies).

alter table public.appointments
    add column if not exists source text not null default 'owner';

alter table public.appointments
    drop constraint if exists appointments_source_check;
alter table public.appointments
    add constraint appointments_source_check check (source in ('public', 'owner'));

comment on column public.appointments.source is
'public: agendado pelo cliente no link; owner: criado pelo dono no painel. Definido pelo banco.';

create or replace function public.set_appointment_source()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    if tg_op = 'INSERT' then
        new.source := case
            when coalesce(pg_catalog.current_setting('role', true), '') = 'anon' then 'public'
            else 'owner'
        end;
    else
        new.source := old.source;
    end if;
    return new;
end;
$function$;

drop trigger if exists appointments_set_source on public.appointments;
create trigger appointments_set_source
before insert or update of source on public.appointments
for each row
execute function public.set_appointment_source();

revoke all on function public.set_appointment_source() from public, anon, authenticated;

-- The dashboard polls for link bookings created after a moment.
create index if not exists appointments_public_created_idx
    on public.appointments (profile_id, created_at)
    where source = 'public';

alter table public.barbershops
    add column if not exists notify_booking_email boolean not null default true,
    add column if not exists notify_booking_sound boolean not null default true;

comment on column public.barbershops.notify_booking_email is
'Enviar e-mail ao dono a cada agendamento feito pelo link público.';
comment on column public.barbershops.notify_booking_sound is
'Tocar som no painel quando chegar agendamento pelo link público.';
