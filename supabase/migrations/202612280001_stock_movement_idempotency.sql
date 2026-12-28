-- Idempotency for stock entries and adjustments, like sales and expenses
-- (202612240001). A retry after a lost response reuses the same key, so it
-- returns the movement saved the first time instead of adding the stock (and the
-- purchase expense) twice. The same key with other data is refused.
-- Keep transaction control out of this file; the Supabase migration runner
-- must apply each migration as one transaction.
--
-- Apply this BEFORE deploying the backend that sends p_idempotency_key. The
-- backend already in production keeps working: the new parameter is optional.

alter table public.inventory_movements
    add column if not exists idempotency_key text;

do $migration$
begin
    if not exists (
        select 1 from pg_constraint
         where conname = 'inventory_movements_idempotency_key_length_check'
           and conrelid = 'public.inventory_movements'::regclass
    ) then
        alter table public.inventory_movements
            add constraint inventory_movements_idempotency_key_length_check
            check (idempotency_key is null or length(idempotency_key) <= 64);
    end if;

    if not exists (
        select 1 from pg_constraint
         where conname = 'inventory_movements_profile_idempotency_key_key'
           and conrelid = 'public.inventory_movements'::regclass
    ) then
        alter table public.inventory_movements
            add constraint inventory_movements_profile_idempotency_key_key
            unique (profile_id, idempotency_key);
    end if;
end
$migration$;

-- A new parameter is a new signature: drop the old one, otherwise a call without
-- the key would match both functions and fail as ambiguous.
drop function if exists public.products_record_movement(uuid, text, integer, smallint, text, text);

-- Same as 202611250012, plus the idempotency key.
create or replace function public.products_record_movement(
    p_product_id uuid,
    p_movement_type text,
    p_quantity integer,
    p_direction smallint,
    p_reason text,
    p_note text,
    p_idempotency_key text default null
)
returns public.inventory_movements
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_profile_id uuid := public.products_authenticated_profile_id();
    v_direction smallint;
    v_product public.products%rowtype;
    v_stock integer;
    v_movement public.inventory_movements;
    v_total numeric(12,2);
    v_description text;
    v_note text;
begin
    if p_movement_type not in ('entry', 'adjustment') then
        raise exception 'Tipo de movimentação inválido.' using errcode = '22023';
    end if;
    if p_quantity is null or p_quantity <= 0 then
        raise exception 'A quantidade deve ser positiva.' using errcode = '22023';
    end if;

    if p_movement_type = 'entry' then
        v_direction := 1;
    else
        if p_direction not in (-1, 1) then
            raise exception 'Direção de ajuste inválida.' using errcode = '22023';
        end if;
        if p_reason is null or length(btrim(p_reason)) = 0 then
            raise exception 'Ajuste de estoque exige motivo.' using errcode = '22023';
        end if;
        v_direction := p_direction;
    end if;

    select p.*
      into v_product
      from public.products p
     where p.id = p_product_id
       and p.profile_id = v_profile_id
       for update;

    if not found then
        raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0002';
    end if;

    -- A retry of a movement already saved returns it. Checked after the product
    -- lock (two simultaneous sends wait for each other) and before the stock and
    -- cost checks, which the first send may have changed.
    if p_idempotency_key is not null then
        select m.*
          into v_movement
          from public.inventory_movements m
         where m.profile_id = v_profile_id
           and m.idempotency_key = p_idempotency_key;

        if found then
            if v_movement.product_id is distinct from v_product.id
               or v_movement.movement_type is distinct from p_movement_type
               or v_movement.direction is distinct from v_direction
               or v_movement.quantity is distinct from p_quantity
               or v_movement.reason is distinct from nullif(btrim(p_reason), '')
               or v_movement.note is distinct from nullif(btrim(p_note), '') then
                raise exception 'IDEMPOTENCY_KEY_REUSED' using errcode = '22023';
            end if;
            return v_movement;
        end if;
    end if;

    if v_direction = -1 then
        select coalesce(sum(m.direction * m.quantity), 0)::integer
          into v_stock
          from public.inventory_movements m
         where m.profile_id = v_profile_id
           and m.product_id = v_product.id;

        if v_stock < p_quantity then
            raise exception 'ESTOQUE_INSUFICIENTE' using errcode = '22023';
        end if;
    end if;

    insert into public.inventory_movements (
        profile_id, product_id, movement_type, direction, quantity,
        reason, note, created_by, idempotency_key
    ) values (
        v_profile_id, v_product.id, p_movement_type, v_direction, p_quantity,
        nullif(btrim(p_reason), ''), nullif(btrim(p_note), ''), auth.uid(),
        p_idempotency_key
    )
    returning * into v_movement;

    if p_movement_type = 'entry' then
        if v_product.cost is null or v_product.cost <= 0 then
            raise exception 'PRODUCT_COST_REQUIRED' using errcode = '22023';
        end if;

        v_total := round(v_product.cost * p_quantity, 2);
        if v_total is null or v_total > 99999999.99 then
            raise exception 'STOCK_EXPENSE_INVALID' using errcode = '22023';
        end if;

        v_description := 'Compra de estoque: ' || v_product.name;
        v_note := 'Entrada de ' || p_quantity || ' un. x ' || v_product.cost::text || ' por un.';
        if nullif(btrim(p_note), '') is not null then
            v_note := v_note || ' ' || btrim(p_note);
        end if;
        v_note := left(v_note, 500);

        insert into public.expenses (
            profile_id, source_type, inventory_movement_id, description,
            amount, currency, spent_at, note, created_at, updated_at
        ) values (
            v_profile_id, 'stock_entry', v_movement.id, v_description,
            v_total, 'BRL', v_movement.created_at, v_note,
            v_movement.created_at, v_movement.created_at
        );
    end if;

    return v_movement;
end;
$function$;

revoke all on function public.products_record_movement(uuid, text, integer, smallint, text, text, text)
    from public, anon, authenticated;

grant execute on function public.products_record_movement(uuid, text, integer, smallint, text, text, text)
    to authenticated;

-- The API caches function signatures.
notify pgrst, 'reload schema';
