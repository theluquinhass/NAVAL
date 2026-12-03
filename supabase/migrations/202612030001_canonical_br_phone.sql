-- One customer per real phone number.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Before: normalize_br_phone() only dropped +55, so "84 99659-0488" and
-- "84 9659-0488" (mobile typed without the 9) were two customers.
-- Now:
--   * normalize_br_phone(): drops +55/55 and trunk zeros and adds the 9 to an
--     8-digit mobile (local part starting with 6-9). Landlines (2-5) keep 10
--     digits. Result: DDD + number (10 or 11 digits) or null.
--   * A number typed without DDD (8 digits, or 9 starting with 9) gets the
--     barbershop's DDD (from barbershops.phone) when a customer or an
--     appointment is saved, so it also matches the same customer.
--   * Existing customers that now collide are merged into the oldest one:
--     appointments and reminders move to it, opt-out is kept if any had it.

create or replace function public.normalize_br_phone(p_phone text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $function$
declare
    v_digits text;
begin
    if p_phone is null then
        return null;
    end if;

    -- DDDs never start with 0: leading zeros are the trunk prefix (0 84 ...).
    v_digits := pg_catalog.ltrim(pg_catalog.regexp_replace(p_phone, '[^0-9]', '', 'g'), '0');

    if pg_catalog.length(v_digits) in (12, 13)
       and pg_catalog.left(v_digits, 2) = '55' then
        v_digits := pg_catalog.substr(v_digits, 3);
    end if;

    -- Mobile typed without the leading 9 (DDD + 8 digits starting with 6-9).
    if pg_catalog.length(v_digits) = 10
       and pg_catalog.substr(v_digits, 3, 1) between '6' and '9' then
        v_digits := pg_catalog.left(v_digits, 2) || '9' || pg_catalog.substr(v_digits, 3);
    end if;

    if pg_catalog.length(v_digits) not in (10, 11) then
        return null;
    end if;

    return v_digits;
end;
$function$;

-- Prefixes the DDD to a number typed without it; anything else is returned
-- unchanged (normalize_br_phone decides if it is valid).
create or replace function public.br_phone_with_area(p_phone text, p_area text)
returns text
language plpgsql
immutable
parallel safe
set search_path = ''
as $function$
declare
    v_digits text;
begin
    if p_phone is null or p_area is null or p_area !~ '^[1-9][0-9]$' then
        return p_phone;
    end if;

    v_digits := pg_catalog.regexp_replace(p_phone, '[^0-9]', '', 'g');
    if pg_catalog.length(v_digits) = 8
       or (pg_catalog.length(v_digits) = 9 and pg_catalog.left(v_digits, 1) = '9') then
        return p_area || v_digits;
    end if;

    return p_phone;
end;
$function$;

-- The barbershop's DDD, from its own phone (null when it has none).
create or replace function public.barbershop_area_code(p_profile_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
    select pg_catalog.left(public.normalize_br_phone(b.phone), 2)
      from public.barbershops b
     where b.id = p_profile_id;
$function$;

revoke all on function public.br_phone_with_area(text, text) from public;
revoke all on function public.barbershop_area_code(uuid) from public, anon, authenticated;

-- Customers saved by the owner: fill the DDD before phone_normalized is
-- generated (generated columns are computed after BEFORE triggers).
create or replace function public.complete_customer_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
    new.phone := public.br_phone_with_area(new.phone, public.barbershop_area_code(new.profile_id));
    return new;
end;
$function$;

drop trigger if exists customers_complete_phone on public.customers;
create trigger customers_complete_phone
before insert or update of phone on public.customers
for each row
execute function public.complete_customer_phone();

revoke all on function public.complete_customer_phone() from public, anon, authenticated;

-- Same attach logic as 202611250002, now completing the DDD first so the
-- appointment and its customer keep the full number.
create or replace function public.attach_appointment_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_phone_normalized text;
    v_customer_id uuid;
begin
    new.customer_id := null;
    new.customer_phone := public.br_phone_with_area(
        new.customer_phone, public.barbershop_area_code(new.profile_id)
    );
    v_phone_normalized := public.normalize_br_phone(new.customer_phone);

    if v_phone_normalized is null then
        return new;
    end if;

    insert into public.customers (profile_id, name, phone)
    values (new.profile_id, new.customer_name, new.customer_phone)
    on conflict (profile_id, phone_normalized) do nothing
    returning id into v_customer_id;

    if v_customer_id is null then
        select c.id into v_customer_id
          from public.customers c
         where c.profile_id = new.profile_id
           and c.phone_normalized = v_phone_normalized;

        if v_customer_id is null then
            insert into public.customers (profile_id, name, phone)
            values (new.profile_id, new.customer_name, new.customer_phone)
            on conflict (profile_id, phone_normalized) do nothing
            returning id into v_customer_id;
        end if;
    end if;

    new.customer_id := v_customer_id;
    return new;
end;
$function$;

revoke all on function public.attach_appointment_customer() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Existing data: merge customers that are now the same number.
-- ---------------------------------------------------------------------------

create temporary table customer_phone_merge on commit drop as
with keyed as (
    select c.id,
           c.profile_id,
           c.created_at,
           public.normalize_br_phone(
               public.br_phone_with_area(c.phone, public.barbershop_area_code(c.profile_id))
           ) as phone_key
      from public.customers c
),
ranked as (
    select id,
           profile_id,
           first_value(id) over (
               partition by profile_id, phone_key order by created_at, id
           ) as keeper
      from keyed
     where phone_key is not null
)
select id as duplicate_id, keeper as keeper_id, profile_id
  from ranked
 where id <> keeper;

update public.appointments a
   set customer_id = m.keeper_id
  from customer_phone_merge m
 where a.customer_id = m.duplicate_id
   and a.profile_id = m.profile_id;

update public.customer_reminders r
   set customer_id = m.keeper_id
  from customer_phone_merge m
 where r.customer_id = m.duplicate_id
   and r.profile_id = m.profile_id;

-- A customer who asked not to receive reminders under any copy keeps that.
update public.customers k
   set reminders_opt_out = true
 where k.reminders_opt_out = false
   and exists (
       select 1
         from customer_phone_merge m
         join public.customers d on d.id = m.duplicate_id
        where m.keeper_id = k.id
          and d.reminders_opt_out
   );

delete from public.customers c
 using customer_phone_merge m
 where c.id = m.duplicate_id;

-- Recompute phone_normalized with the new rule (and fill missing DDDs).
update public.customers set phone = phone;

-- Appointments that had no customer because the number lacked the DDD.
insert into public.customers (profile_id, name, phone)
select distinct on (a.profile_id, public.normalize_br_phone(completed.phone))
       a.profile_id, a.customer_name, completed.phone
  from public.appointments a
  cross join lateral (
      select public.br_phone_with_area(a.customer_phone, public.barbershop_area_code(a.profile_id)) as phone
  ) completed
 where a.customer_id is null
   and public.normalize_br_phone(completed.phone) is not null
 order by a.profile_id, public.normalize_br_phone(completed.phone), a.starts_at desc
on conflict (profile_id, phone_normalized) do nothing;

update public.appointments a
   set customer_id = c.id
  from public.customers c
 where a.customer_id is null
   and c.profile_id = a.profile_id
   and c.phone_normalized = public.normalize_br_phone(
       public.br_phone_with_area(a.customer_phone, public.barbershop_area_code(a.profile_id))
   );
