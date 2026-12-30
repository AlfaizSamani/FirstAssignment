-- 0005_checkout_and_orders.sql — transactional checkout with server-side pricing.
--
-- The client sends ONLY: contact details, a shipping address and an idempotency key.
-- Products, quantities and prices are read from the caller's own cart and the products
-- table inside this transaction. No price or total is ever accepted from the client.

create or replace function public._order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'order_status', o.order_status,
    'payment_status', o.payment_status,
    'subtotal_paise', o.subtotal_paise,
    'total_paise', o.total_paise,
    'currency', o.currency,
    'shipping_address', o.shipping_address_snapshot,
    'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', oi.product_id,
        'name', oi.product_name_snapshot,
        'sku', oi.sku_snapshot,
        'unit_price_paise', oi.unit_price_paise,
        'quantity', oi.quantity,
        'line_total_paise', oi.line_total_paise
      ) order by oi.product_name_snapshot, oi.id)
      from public.order_items oi where oi.order_id = o.id), '[]'::jsonb)
  )
  from public.orders o
  where o.id = p_order_id
$$;

create or replace function public.checkout_place_order(
  p_guest_token text,
  p_idempotency_key uuid,
  p_contact jsonb,
  p_shipping_address jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_gs uuid;
  v_cart uuid;
  v_locked boolean;
  v_existing public.orders%rowtype;
  v_max integer;
  v_email text := lower(btrim(coalesce(p_contact ->> 'email', '')));
  v_name text := btrim(coalesce(p_contact ->> 'full_name', ''));
  v_phone text := btrim(coalesce(p_contact ->> 'phone', ''));
  v_line1 text := btrim(coalesce(p_shipping_address ->> 'line1', ''));
  v_line2 text := btrim(coalesce(p_shipping_address ->> 'line2', ''));
  v_city text := btrim(coalesce(p_shipping_address ->> 'city', ''));
  v_state text := btrim(coalesce(p_shipping_address ->> 'state', ''));
  v_postal text := btrim(coalesce(p_shipping_address ->> 'postal_code', ''));
  v_snapshot jsonb;
  v_subtotal bigint := 0;
  v_lines integer := 0;
  v_order_id uuid;
  v_order_number text;
  r record;
begin
  if p_idempotency_key is null then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED' using errcode = 'P0001';
  end if;

  if v_uid is null then
    v_gs := public._guest_session_id(p_guest_token);
    if v_gs is null then
      raise exception 'GUEST_SESSION_REQUIRED' using errcode = 'P0001';
    end if;
  end if;

  -- Replay of a request we already completed: return the same order, create nothing.
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if (v_uid is not null and v_existing.user_id = v_uid)
       or (v_uid is null and v_existing.guest_session_id = v_gs) then
      return public._order_json(v_existing.id) || jsonb_build_object('replayed', true);
    end if;
    raise exception 'IDEMPOTENCY_KEY_CONFLICT' using errcode = 'P0001';
  end if;

  -- Validate and normalise contact + address; only known fields are stored.
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'INVALID_EMAIL' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  if v_phone !~ '^[0-9+() -]{7,20}$' then
    raise exception 'INVALID_PHONE' using errcode = 'P0001';
  end if;
  if char_length(v_line1) not between 1 and 200 or char_length(v_line2) > 200
     or char_length(v_city) not between 1 and 100 or char_length(v_state) not between 1 and 100 then
    raise exception 'INVALID_ADDRESS' using errcode = 'P0001';
  end if;
  if v_postal !~ '^[1-9][0-9]{5}$' then
    raise exception 'INVALID_POSTAL_CODE' using errcode = 'P0001';
  end if;
  v_snapshot := jsonb_build_object(
    'full_name', v_name, 'email', v_email, 'phone', v_phone,
    'line1', v_line1, 'line2', v_line2, 'city', v_city, 'state', v_state,
    'postal_code', v_postal, 'country', 'IN');

  -- 1. the caller's own cart, locked: a second click waits here
  v_cart := public._active_cart_id(p_guest_token, false);
  if v_cart is not null then
    perform 1 from public.carts where id = v_cart and status = 'active' for update;
    v_locked := found;
  end if;

  -- A concurrent request with the same key may have finished while we waited.
  select * into v_existing from public.orders where idempotency_key = p_idempotency_key;
  if found then
    if (v_uid is not null and v_existing.user_id = v_uid)
       or (v_uid is null and v_existing.guest_session_id = v_gs) then
      return public._order_json(v_existing.id) || jsonb_build_object('replayed', true);
    end if;
    raise exception 'IDEMPOTENCY_KEY_CONFLICT' using errcode = 'P0001';
  end if;

  if v_cart is null or not coalesce(v_locked, false) then
    raise exception 'CART_EMPTY' using errcode = 'P0001';
  end if;

  select max_quantity_per_item into v_max from public.store_settings;

  -- 2–5. lock product rows in a stable order (no deadlocks, no overselling),
  --      then validate status, quantity and stock against the locked rows.
  for r in
    select ci.quantity, p.id, p.name, p.is_active, p.inventory_quantity, p.price_paise
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.cart_id = v_cart
    order by p.id
    for update of p
  loop
    if not r.is_active then
      raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001', detail = r.name;
    end if;
    if r.quantity > v_max then
      raise exception 'QUANTITY_LIMIT' using errcode = 'P0001', detail = r.name;
    end if;
    if r.inventory_quantity < r.quantity then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001', detail = r.name;
    end if;
    v_lines := v_lines + 1;
    -- 6. totals from database prices, integer paise
    v_subtotal := v_subtotal + r.price_paise::bigint * r.quantity;
  end loop;

  if v_lines = 0 then
    raise exception 'CART_EMPTY' using errcode = 'P0001';
  end if;

  -- 7. the order (simulated payment: no gateway, no card data)
  v_order_number := 'FA-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-'
    || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.orders (
    order_number, user_id, guest_session_id, guest_email, order_status, payment_status,
    subtotal_paise, total_paise, currency, shipping_address_snapshot, idempotency_key)
  values (
    v_order_number, v_uid, v_gs, case when v_uid is null then v_email end, 'confirmed', 'simulated_paid',
    v_subtotal, v_subtotal, 'INR', v_snapshot, p_idempotency_key)
  returning id into v_order_id;

  -- 8. immutable price snapshots
  insert into public.order_items (
    order_id, product_id, product_name_snapshot, sku_snapshot, unit_price_paise, quantity, line_total_paise)
  select v_order_id, p.id, p.name, p.sku, p.price_paise, ci.quantity, p.price_paise::bigint * ci.quantity
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = v_cart;

  -- 9. inventory (flagged as a system write so it is not logged as an admin edit)
  perform set_config('app.system_write', 'on', true);
  update public.products p
  set inventory_quantity = p.inventory_quantity - ci.quantity,
      purchase_count = p.purchase_count + ci.quantity
  from public.cart_items ci
  where ci.cart_id = v_cart and ci.product_id = p.id;
  perform set_config('app.system_write', 'off', true);

  insert into public.product_events (user_id, guest_session_id, product_id, event_type)
  select v_uid, v_gs, ci.product_id, 'purchase'
  from public.cart_items ci where ci.cart_id = v_cart;

  -- 11. close the purchased cart
  update public.carts set status = 'converted' where id = v_cart;

  return public._order_json(v_order_id) || jsonb_build_object('replayed', false);
end;
$$;

-- One order, only for its owner: the signed-in customer, or the same guest browser session.
-- Returns null for anything else (no hint whether the order exists).
create or replace function public.order_get(p_guest_token text, p_order_number text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_gs uuid := public._guest_session_id(p_guest_token);
  v_id uuid;
begin
  if p_order_number is null or p_order_number !~ '^FA-[0-9]{6}-[0-9A-F]{8}$' then
    return null;
  end if;
  select o.id into v_id
  from public.orders o
  where o.order_number = p_order_number
    and ((v_uid is not null and o.user_id = v_uid)
      or (o.user_id is null and v_gs is not null and o.guest_session_id = v_gs));
  if v_id is null then
    return null;
  end if;
  return public._order_json(v_id);
end;
$$;

revoke execute on function public._order_json(uuid) from public, anon, authenticated;
revoke execute on function public.checkout_place_order(text, uuid, jsonb, jsonb) from public;
revoke execute on function public.order_get(text, text) from public;
grant execute on function public.checkout_place_order(text, uuid, jsonb, jsonb) to anon, authenticated, service_role;
grant execute on function public.order_get(text, text) to anon, authenticated, service_role;
