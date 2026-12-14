-- Schedule blocks: the owner closes part of the agenda (lunch, day off, a
-- personal errand) without changing the weekly working hours.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
--   * schedule_blocks: one row per closed interval, per barbershop (RLS by
--     owner + the subscription rule of the other panel tables).
--   * A confirmed appointment can never fall inside a block, whoever books it
--     (public link or panel): trigger on appointments, SQLSTATE PT409.
--   * A block can never cover a confirmed appointment (PT409); the owner
--     cancels or moves the customer first.
--   * Both checks take the same per-barbershop advisory lock, so a booking
--     and a block created at the same time cannot both pass.
--   * get_public_busy_times also returns the blocks, so the public page never
--     offers a blocked slot. It does not say why the time is busy.
--   * Account deletion needs no change: profile_id cascades from barbershops.

create table if not exists public.schedule_blocks (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null references public.barbershops(id) on delete cascade,
    starts_at timestamptz not null,
    ends_at timestamptz not null,
    reason text,
    created_at timestamptz not null default now(),
    constraint schedule_blocks_interval_check check (ends_at > starts_at),
    constraint schedule_blocks_length_check check (ends_at - starts_at <= interval '31 days'),
    constraint schedule_blocks_reason_check check (reason is null or length(reason) <= 80)
);

comment on table public.schedule_blocks is
'Intervalos fechados na agenda pelo dono (almoço, folga). Nenhum agendamento confirmado pode cair dentro de um bloqueio.';

create index if not exists schedule_blocks_profile_starts_idx
    on public.schedule_blocks (profile_id, starts_at);

alter table public.schedule_blocks enable row level security;

revoke all on table public.schedule_blocks from public, anon, authenticated;
grant select, insert, delete on table public.schedule_blocks to authenticated;

drop policy if exists "Owners can manage their schedule blocks" on public.schedule_blocks;
create policy "Owners can manage their schedule blocks"
    on public.schedule_blocks for all to authenticated
    using (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.barbershops b
         where b.id = profile_id and b.user_id = (select auth.uid())
    ));

-- Same rule as the other panel tables (202611300001).
drop policy if exists "Subscription required for panel data" on public.schedule_blocks;
create policy "Subscription required for panel data" on public.schedule_blocks
    as restrictive
    for all
    to authenticated
    using ((select public.billing_caller_has_access()))
    with check ((select public.billing_caller_has_access()));

-- Serializes bookings and blocks of one barbershop inside the transaction.
create or replace function public.schedule_lock(p_profile_id uuid)
returns void
language sql
set search_path = ''
as $function$
    select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naval-schedule:' || p_profile_id::text, 0));
$function$;

revoke all on function public.schedule_lock(uuid) from public, anon, authenticated;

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

drop trigger if exists schedule_blocks_reject_booked on public.schedule_blocks;
create trigger schedule_blocks_reject_booked
    before insert on public.schedule_blocks
    for each row execute function public.schedule_blocks_reject_booked();

-- SECURITY DEFINER: the public booking (anon) cannot read schedule_blocks.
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

drop trigger if exists appointments_reject_blocked on public.appointments;
create trigger appointments_reject_blocked
    before insert or update of status, starts_at, ends_at on public.appointments
    for each row execute function public.appointments_reject_blocked();

-- Same contract as 202611240001, plus the blocks of the day.
create or replace function public.get_public_busy_times(
    p_slug text,
    p_date text
)
returns table (
    starts_at timestamptz,
    ends_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
    v_date date;
    v_today date := (
        statement_timestamp() at time zone 'America/Fortaleza'
    )::date;
    v_profile_id uuid;
    v_from timestamptz;
    v_to timestamptz;
begin
    if p_slug is null or btrim(p_slug) = '' then
        raise exception 'Slug da barbearia obrigatório.'
            using errcode = '22023';
    end if;

    if p_date is null or p_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Data deve usar o formato YYYY-MM-DD.'
            using errcode = '22007';
    end if;

    begin
        v_date := p_date::date;
    exception
        when invalid_datetime_format
          or datetime_field_overflow
          or invalid_text_representation then
            raise exception 'Data inválida.'
                using errcode = '22007';
    end;

    if to_char(v_date, 'YYYY-MM-DD') <> p_date then
        raise exception 'Data inválida.'
            using errcode = '22007';
    end if;

    if v_date < v_today then
        raise exception 'A data não pode ser anterior ao dia atual.'
            using errcode = '22023';
    end if;

    if v_date > v_today + 90 then
        raise exception 'A data não pode ultrapassar 90 dias de antecedência.'
            using errcode = '22023';
    end if;

    begin
        select b.id
          into strict v_profile_id
          from public.barbershops as b
         where b.slug = p_slug;
    exception
        when no_data_found then
            raise exception 'Barbearia não encontrada.'
                using errcode = 'P0002';
        when too_many_rows then
            raise exception 'Slug da barbearia não é único.'
                using errcode = '21000';
    end;

    v_from := v_date::timestamp
        at time zone 'America/Fortaleza';
    v_to := (v_date + 1)::timestamp
        at time zone 'America/Fortaleza';

    return query
    select a.starts_at, a.ends_at
      from public.appointments as a
     where a.profile_id = v_profile_id
       and a.status = 'confirmed'
       and a.starts_at < v_to
       and a.ends_at > v_from
    union all
    select sb.starts_at, sb.ends_at
      from public.schedule_blocks as sb
     where sb.profile_id = v_profile_id
       and sb.starts_at < v_to
       and sb.ends_at > v_from;
end;
$function$;

revoke all
    on function public.get_public_busy_times(text, text)
    from public;

grant execute
    on function public.get_public_busy_times(text, text)
    to anon, authenticated;
