-- 0004_guest_sessions_and_cart.sql — guest sessions and every cart operation.
--
-- Ownership is NEVER taken from a client-supplied cart id. A cart is resolved from
--   1. auth.uid()            (signed-in customer), otherwise
--   2. the raw guest token   (sent by our server from the HttpOnly cookie; only its hash is stored).
-- Errors are raised with stable codes in the message (P0001) that the app maps to copy.

create or replace function public._hash_guest_token(p_token text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

-- Returns the session id for a valid, unexpired token; null otherwise.
create or replace function public._guest_session_id(p_token text)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select gs.id
  from public.guest_sessions gs
  where p_token is not null
    and char_length(p_token) between 32 and 128
    and gs.token_hash = public._hash_guest_token(p_token)
    and gs.expires_at > now()
$$;

-- Issues a new guest session and returns the raw token ONCE (244 random bits from the
-- server CSPRNG). The caller (our server) stores it in an HttpOnly cookie.
create or replace function public.guest_session_create()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_ttl integer;
  v_expires timestamptz;
begin
  select guest_session_ttl_days into v_ttl from public.store_settings;
  v_expires := now() + make_interval(days => coalesce(v_ttl, 30));
  insert into public.guest_sessions (token_hash, expires_at)
  values (public._hash_guest_token(v_token), v_expires);
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- Resolves (optionally creating) the caller's active cart.
create or replace function public._active_cart_id(p_guest_token text, p_create boolean)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_gs uuid;
  v_cart uuid;
begin
  if v_uid is not null then
    select id into v_cart from public.carts where user_id = v_uid and status = 'active';
    if v_cart is null and p_create then
      insert into public.carts (user_id) values (v_uid)
      on conflict (user_id) where status = 'active' and user_id is not null do nothing
      returning id into v_cart;
      if v_cart is null then
        select id into v_cart from public.carts where user_id = v_uid and status = 'active';
      end if;
    end if;
    return v_cart;
  end if;

  v_gs := public._guest_session_id(p_guest_token);
  if v_gs is null then
    if p_create then
      raise exception 'GUEST_SESSION_REQUIRED' using errcode = 'P0001';
    end if;
    return null;
  end if;

  select id into v_cart from public.carts where guest_session_id = v_gs and status = 'active';
  if v_cart is null and p_create then
    update public.guest_sessions set last_seen_at = now() where id = v_gs;
    insert into public.carts (guest_session_id) values (v_gs)
    on conflict (guest_session_id) where status = 'active' and guest_session_id is not null do nothing
    returning id into v_cart;
    if v_cart is null then
      select id into v_cart from public.carts where guest_session_id = v_gs and status = 'active';
    end if;
  end if;
  return v_cart;
end;
$$;

create or replace function public._cart_json(p_cart_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(
      jsonb_build_object(
        'product_id', p.id,
        'slug', p.slug,
        'name', p.name,
        'sku', p.sku,
        'image_path', p.image_path,
        'unit_price_paise', p.price_paise,
        'quantity', ci.quantity,
        'line_total_paise', p.price_paise::bigint * ci.quantity,
        'inventory_quantity', p.inventory_quantity,
        'issue', case
          when not p.is_active then 'unavailable'
          when p.inventory_quantity < ci.quantity then 'insufficient_stock'
        end
      ) order by ci.created_at, ci.id) filter (where ci.id is not null), '[]'::jsonb),
    'subtotal_paise', coalesce(sum(p.price_paise::bigint * ci.quantity) filter (where p.is_active), 0),
    'item_count', coalesce(sum(ci.quantity), 0),
    'max_quantity_per_item', (select max_quantity_per_item from public.store_settings)
  )
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.cart_id = p_cart_id
$$;

create or replace function public.cart_get(p_guest_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return public._cart_json(public._active_cart_id(p_guest_token, false));
end;
$$;

create or replace function public.cart_add_item(p_guest_token text, p_product_id uuid, p_quantity integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_max integer;
  v_cart uuid;
  v_active boolean;
  v_stock integer;
  v_existing integer;
  v_new integer;
begin
  select max_quantity_per_item into v_max from public.store_settings;
  if p_quantity is null or p_quantity < 1 or p_quantity > v_max then
    raise exception 'INVALID_QUANTITY' using errcode = 'P0001';
  end if;

  select is_active, inventory_quantity into v_active, v_stock
  from public.products where id = p_product_id;
  if not found or not v_active then
    raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
  end if;

  v_cart := public._active_cart_id(p_guest_token, true);
  -- serialise concurrent writers on the same cart
  perform 1 from public.carts where id = v_cart for update;

  select quantity into v_existing from public.cart_items where cart_id = v_cart and product_id = p_product_id;
  v_new := coalesce(v_existing, 0) + p_quantity;
  if v_new > v_max then
    raise exception 'QUANTITY_LIMIT' using errcode = 'P0001';
  end if;
  if v_new > v_stock then
    raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
  end if;

  insert into public.cart_items (cart_id, product_id, quantity)
  values (v_cart, p_product_id, v_new)
  on conflict (cart_id, product_id) do update set quantity = excluded.quantity;
  update public.carts set updated_at = now() where id = v_cart;

  insert into public.product_events (user_id, guest_session_id, product_id, event_type)
  values (auth.uid(), case when auth.uid() is null then public._guest_session_id(p_guest_token) end, p_product_id, 'add_to_cart');

  return public._cart_json(v_cart);
end;
$$;

-- Sets an absolute quantity. 0 removes the line.
create or replace function public.cart_set_quantity(p_guest_token text, p_product_id uuid, p_quantity integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_max integer;
  v_cart uuid;
  v_active boolean;
  v_stock integer;
begin
  select max_quantity_per_item into v_max from public.store_settings;
  if p_quantity is null or p_quantity < 0 or p_quantity > v_max then
    raise exception 'INVALID_QUANTITY' using errcode = 'P0001';
  end if;

  v_cart := public._active_cart_id(p_guest_token, false);
  if v_cart is null then
    return public._cart_json(null);
  end if;
  perform 1 from public.carts where id = v_cart for update;

  if p_quantity = 0 then
    delete from public.cart_items where cart_id = v_cart and product_id = p_product_id;
  else
    select is_active, inventory_quantity into v_active, v_stock
    from public.products where id = p_product_id;
    if not found or not v_active then
      raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001';
    end if;
    if p_quantity > v_stock then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;
    update public.cart_items set quantity = p_quantity
    where cart_id = v_cart and product_id = p_product_id;
    if not found then
      raise exception 'CART_ITEM_NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  update public.carts set updated_at = now() where id = v_cart;
  return public._cart_json(v_cart);
end;
$$;

create or replace function public.cart_remove_item(p_guest_token text, p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return public.cart_set_quantity(p_guest_token, p_product_id, 0);
end;
$$;

-- Guest → customer cart migration. One transaction; never overwrites the customer's cart.
-- Returns { merged, reason?, adjusted[], skipped[], cart }.
create or replace function public.cart_merge_guest(p_guest_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_gs uuid;
  v_expires timestamptz;
  v_gcart uuid;
  v_ucart uuid;
  v_max integer;
  v_existing integer;
  v_target integer;
  v_adjusted jsonb := '[]'::jsonb;
  v_skipped jsonb := '[]'::jsonb;
  r record;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;

  if p_guest_token is null or char_length(p_guest_token) not between 32 and 128 then
    return jsonb_build_object('merged', false, 'reason', 'no_guest_session',
      'adjusted', v_adjusted, 'skipped', v_skipped,
      'cart', public._cart_json(public._active_cart_id(null, false)));
  end if;

  -- Lock the session row: two logins racing with the same cookie merge only once.
  select id, expires_at into v_gs, v_expires
  from public.guest_sessions
  where token_hash = public._hash_guest_token(p_guest_token)
  for update;

  if v_gs is null then
    return jsonb_build_object('merged', false, 'reason', 'no_guest_session',
      'adjusted', v_adjusted, 'skipped', v_skipped,
      'cart', public._cart_json(public._active_cart_id(null, false)));
  end if;

  if v_expires <= now() then
    update public.carts set status = 'abandoned' where guest_session_id = v_gs and status = 'active';
    return jsonb_build_object('merged', false, 'reason', 'guest_session_expired',
      'adjusted', v_adjusted, 'skipped', v_skipped,
      'cart', public._cart_json(public._active_cart_id(null, false)));
  end if;

  select id into v_gcart from public.carts
  where guest_session_id = v_gs and status = 'active'
  for update;

  if v_gcart is null or not exists (select 1 from public.cart_items where cart_id = v_gcart) then
    return jsonb_build_object('merged', false, 'reason', 'guest_cart_empty',
      'adjusted', v_adjusted, 'skipped', v_skipped,
      'cart', public._cart_json(public._active_cart_id(null, false)));
  end if;

  select max_quantity_per_item into v_max from public.store_settings;
  v_ucart := public._active_cart_id(null, true);
  perform 1 from public.carts where id = v_ucart for update;

  for r in
    select ci.product_id, ci.quantity, p.name, p.is_active, p.inventory_quantity
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.cart_id = v_gcart
    order by ci.product_id
  loop
    if not r.is_active or r.inventory_quantity <= 0 then
      v_skipped := v_skipped || jsonb_build_object('product_id', r.product_id, 'name', r.name, 'reason', 'unavailable');
      continue;
    end if;

    select quantity into v_existing from public.cart_items
    where cart_id = v_ucart and product_id = r.product_id;
    v_existing := coalesce(v_existing, 0);

    -- combined quantity, capped by stock and the per-item limit; never below what the customer already had
    v_target := greatest(least(v_existing + r.quantity, r.inventory_quantity, v_max), v_existing);

    if v_target > v_existing then
      insert into public.cart_items (cart_id, product_id, quantity)
      values (v_ucart, r.product_id, v_target)
      on conflict (cart_id, product_id) do update set quantity = excluded.quantity;
    end if;

    if v_target < v_existing + r.quantity then
      v_adjusted := v_adjusted || jsonb_build_object(
        'product_id', r.product_id, 'name', r.name,
        'requested', v_existing + r.quantity, 'final', v_target,
        'reason', case when r.inventory_quantity < least(v_existing + r.quantity, v_max) then 'stock_limit' else 'quantity_limit' end);
    end if;
  end loop;

  -- consume the guest cart and revoke the guest session so the old cookie is useless
  update public.carts set status = 'merged' where id = v_gcart;
  update public.guest_sessions set expires_at = now() where id = v_gs;
  update public.product_events set user_id = v_uid where guest_session_id = v_gs and user_id is null;
  update public.carts set updated_at = now() where id = v_ucart;

  return jsonb_build_object('merged', true, 'adjusted', v_adjusted, 'skipped', v_skipped,
    'cart', public._cart_json(v_ucart));
end;
$$;

-- Browsing signals for recommendations. Only view/search may be reported by clients;
-- add_to_cart and purchase are recorded by the cart and checkout functions themselves.
create or replace function public.log_product_event(
  p_guest_token text, p_product_id uuid, p_event_type text, p_search_term text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_term text := nullif(left(btrim(coalesce(p_search_term, '')), 100), '');
begin
  if p_event_type not in ('product_view', 'search') then
    raise exception 'INVALID_EVENT_TYPE' using errcode = 'P0001';
  end if;
  if p_event_type = 'product_view' then
    if not exists (select 1 from public.products where id = p_product_id and is_active) then
      return;
    end if;
    v_term := null;
  elsif v_term is null then
    return;
  else
    p_product_id := null;
  end if;

  insert into public.product_events (user_id, guest_session_id, product_id, event_type, search_term)
  values (auth.uid(), case when auth.uid() is null then public._guest_session_id(p_guest_token) end,
          p_product_id, p_event_type, v_term);
end;
$$;

-- Housekeeping: delete expired guest sessions (their carts cascade). Service role only;
-- schedule with pg_cron if desired:  select public.purge_expired_guest_sessions();
create or replace function public.purge_expired_guest_sessions()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  delete from public.guest_sessions where expires_at < now() - interval '7 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Execution rights: internal helpers are not callable through the API.
revoke execute on function public._hash_guest_token(text) from public, anon, authenticated;
revoke execute on function public._guest_session_id(text) from public, anon, authenticated;
revoke execute on function public._active_cart_id(text, boolean) from public, anon, authenticated;
revoke execute on function public._cart_json(uuid) from public, anon, authenticated;
revoke execute on function public.purge_expired_guest_sessions() from public, anon, authenticated;
grant execute on function public.purge_expired_guest_sessions() to service_role;

revoke execute on function public.guest_session_create() from public;
revoke execute on function public.cart_get(text) from public;
revoke execute on function public.cart_add_item(text, uuid, integer) from public;
revoke execute on function public.cart_set_quantity(text, uuid, integer) from public;
revoke execute on function public.cart_remove_item(text, uuid) from public;
revoke execute on function public.cart_merge_guest(text) from public, anon;
revoke execute on function public.log_product_event(text, uuid, text, text) from public;

grant execute on function public.guest_session_create() to anon, authenticated, service_role;
grant execute on function public.cart_get(text) to anon, authenticated, service_role;
grant execute on function public.cart_add_item(text, uuid, integer) to anon, authenticated, service_role;
grant execute on function public.cart_set_quantity(text, uuid, integer) to anon, authenticated, service_role;
grant execute on function public.cart_remove_item(text, uuid) to anon, authenticated, service_role;
grant execute on function public.cart_merge_guest(text) to authenticated, service_role;
grant execute on function public.log_product_event(text, uuid, text, text) to anon, authenticated, service_role;
