\set alice '00000000-0000-0000-0000-00000000000a'
\set bob   '00000000-0000-0000-0000-00000000000b'
\set halo  '30000000-0000-0000-0000-000000000001'
\set pebble '30000000-0000-0000-0000-000000000002'
\set orbit '30000000-0000-0000-0000-000000000003'
\set hidden '30000000-0000-0000-0000-000000000005'
\set charger '30000000-0000-0000-0000-000000000007'

-- ── guest sessions ──
select t.guest();
select t.set('g1', public.guest_session_create() ->> 'token');
select t.set('g2', public.guest_session_create() ->> 'token');
select t.ok(char_length(t.get('g1')) = 64 and t.get('g1') <> t.get('g2'), 'guest tokens are long and unique');
select t.su();
select t.ok((select count(*) = 0 from public.guest_sessions where token_hash = t.get('g1')), 'the raw token is not stored');
select t.ok((select count(*) = 1 from public.guest_sessions where token_hash = encode(sha256(convert_to(t.get('g1'), 'UTF8')), 'hex')), 'only the SHA-256 hash is stored');

-- ── guest cart ──
select t.guest();
select t.ok((public.cart_add_item(t.get('g1'), :'halo', 2) ->> 'item_count')::int = 2, 'guest adds a product');
select t.ok((public.cart_add_item(t.get('g1'), :'pebble', 1) ->> 'item_count')::int = 3, 'guest adds a second product');
select t.ok((public.cart_get(t.get('g1')) ->> 'subtotal_paise')::bigint = 3050000, 'subtotal uses database prices');
select t.ok((public.cart_set_quantity(t.get('g1'), :'halo', 3) ->> 'item_count')::int = 4, 'guest updates a quantity');
select t.ok((public.cart_remove_item(t.get('g1'), :'pebble') ->> 'item_count')::int = 3, 'guest removes a product');
select t.ok((public.cart_get(t.get('g1')) ->> 'item_count')::int = 3, 'cart is restored from the token on a later visit');
select t.ok((public.cart_get(t.get('g2')) ->> 'item_count')::int = 0, 'another guest session sees its own (empty) cart');
select t.ok((public.cart_get('not-a-real-token-not-a-real-token-xx') ->> 'item_count')::int = 0, 'an unknown token sees nothing');
select t.ok((public.cart_get(encode(sha256(convert_to(t.get('g1'), 'UTF8')), 'hex')) ->> 'item_count')::int = 0, 'the stored hash cannot be used as a token');
select t.throws($$select public.cart_add_item('forged-token-forged-token-forged-token', '30000000-0000-0000-0000-000000000001', 1)$$, '%GUEST_SESSION_REQUIRED%', 'a forged token cannot write a cart');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000001', 0)$$, '%INVALID_QUANTITY%', 'zero quantity rejected');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000001', -3)$$, '%INVALID_QUANTITY%', 'negative quantity rejected');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000001', 1000)$$, '%INVALID_QUANTITY%', 'huge quantity rejected');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000005', 1)$$, '%PRODUCT_UNAVAILABLE%', 'inactive product cannot be added');
select t.throws($$select public.cart_add_item(t.get('g1'), gen_random_uuid(), 1)$$, '%PRODUCT_UNAVAILABLE%', 'unknown product cannot be added');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000001', 3)$$, '%INSUFFICIENT_STOCK%', 'cannot exceed stock (3 in cart + 3 > 5)');
select t.throws($$select public.cart_set_quantity(t.get('g1'), '30000000-0000-0000-0000-000000000001', 6)$$, '%INSUFFICIENT_STOCK%', 'cannot set a quantity above stock');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000007', 2)$$, '%INSUFFICIENT_STOCK%', 'cannot add 2 of the last unit');

-- ── merge case 1: guest cart, customer has no cart ──
select t.login(:'alice');
select t.set('m1', public.cart_merge_guest(t.get('g1'))::text);
select t.ok((t.get('m1')::jsonb ->> 'merged')::boolean and (t.get('m1')::jsonb -> 'cart' ->> 'item_count')::int = 3, 'case 1: guest cart becomes the customer cart');
select t.ok((public.cart_get(null) ->> 'item_count')::int = 3, 'merged cart is the active cart right after login');
select t.ok((select count(*) = 1 from public.carts), 'customer reads only their own cart rows');
-- the old guest session is dead
select t.guest();
select t.ok((public.cart_get(t.get('g1')) ->> 'item_count')::int = 0, 'old guest token no longer shows a cart');
select t.throws($$select public.cart_add_item(t.get('g1'), '30000000-0000-0000-0000-000000000002', 1)$$, '%GUEST_SESSION_REQUIRED%', 'old guest token cannot modify the migrated cart');
select t.login(:'alice');
select t.ok(public.cart_merge_guest(t.get('g1')) ->> 'reason' = 'guest_session_expired', 'replaying the merge does nothing');
select t.ok((public.cart_get(null) ->> 'item_count')::int = 3, 'replayed merge does not double the cart');

-- ── merge cases 2, 3, 4, 5: both have carts, same product, unavailable product, over stock ──
select t.guest();
select t.set('g3', public.guest_session_create() ->> 'token');
select public.cart_add_item(t.get('g3'), :'halo', 4);    -- alice already has 3; stock 5
select public.cart_add_item(t.get('g3'), :'pebble', 2);  -- new for alice
select public.cart_add_item(t.get('g3'), :'orbit', 1);   -- will be deactivated before login
select t.su();
update public.products set is_active = false where id = :'orbit';
select t.login(:'alice');
select t.set('m2', public.cart_merge_guest(t.get('g3'))::text);
select t.ok((select (i ->> 'quantity')::int = 5 from jsonb_array_elements(t.get('m2')::jsonb -> 'cart' -> 'items') i where i ->> 'product_id' = :'halo'),
  'cases 3+5: same product is summed and capped at stock (3 + 4 -> 5)');
select t.ok((select (i ->> 'quantity')::int = 2 from jsonb_array_elements(t.get('m2')::jsonb -> 'cart' -> 'items') i where i ->> 'product_id' = :'pebble'),
  'case 2: guest-only product is added to the existing customer cart');
select t.ok((select count(*) = 0 from jsonb_array_elements(t.get('m2')::jsonb -> 'cart' -> 'items') i where i ->> 'product_id' = :'orbit'),
  'case 4: unavailable product is not carried over');
select t.ok(t.get('m2')::jsonb -> 'skipped' -> 0 ->> 'reason' = 'unavailable', 'case 4: the skipped product is reported');
select t.ok(t.get('m2')::jsonb -> 'adjusted' -> 0 ->> 'reason' = 'stock_limit', 'case 5: the capped quantity is reported');
select t.su();
update public.products set is_active = true where id = :'orbit';

-- ── merge case 6: empty guest cart; case 7: expired guest session ──
select t.guest();
select t.set('g4', public.guest_session_create() ->> 'token');
select t.set('g5', public.guest_session_create() ->> 'token');
select public.cart_add_item(t.get('g5'), :'orbit', 1);
select t.su();
update public.guest_sessions set expires_at = now() - interval '1 minute'
  where token_hash = encode(sha256(convert_to(t.get('g5'), 'UTF8')), 'hex');
select t.login(:'alice');
select t.ok(public.cart_merge_guest(t.get('g4')) ->> 'reason' = 'guest_cart_empty', 'case 6: empty guest cart changes nothing');
select t.ok(public.cart_merge_guest(t.get('g5')) ->> 'reason' = 'guest_session_expired', 'case 7: expired guest session is not merged');
select t.ok(public.cart_merge_guest(null) ->> 'reason' = 'no_guest_session', 'no cookie: nothing to merge');
select t.ok((public.cart_get(null) ->> 'item_count')::int = 7, 'customer cart untouched by cases 6 and 7');
select t.guest();
select t.throws($$select public.cart_merge_guest(t.get('g4'))$$, '%permission denied%', 'guests cannot call merge');
select t.ok((public.cart_get(t.get('g5')) ->> 'item_count')::int = 0, 'expired guest token shows no cart');

-- ── cart isolation between customers ──
select t.login(:'bob');
select t.ok((public.cart_get(null) ->> 'item_count')::int = 0, 'another customer has their own empty cart');
select t.ok((select count(*) = 0 from public.carts) and (select count(*) = 0 from public.cart_items), 'another customer cannot read alice''s cart rows');
select t.throws($$insert into public.cart_items (cart_id, product_id, quantity) select id, '30000000-0000-0000-0000-000000000002', 1 from public.carts$$ ,
  '%permission denied%', 'cart rows cannot be written directly');

-- ── checkout: authenticated, server-side prices ──
select t.login(:'alice');
select t.throws($$select public.checkout_place_order(null, gen_random_uuid(), '{"email":"nope","full_name":"A","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}')$$,
  '%INVALID_EMAIL%', 'invalid email rejected by the database');
select t.throws($$select public.checkout_place_order(null, gen_random_uuid(), '{"email":"a@example.com","full_name":"A","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"12"}')$$,
  '%INVALID_POSTAL_CODE%', 'invalid PIN code rejected by the database');
-- the admin raises a price after the customer filled the cart: the order must use the new price
select t.su();
update public.products set price_paise = 1200000 where id = :'halo';
select t.login(:'alice');
select t.set('o1', public.checkout_place_order(null, '40000000-0000-0000-0000-000000000001',
  '{"email":"alice@example.com","full_name":"Alice A","phone":"+91 99999 99999","total_paise":1,"price_paise":1}',
  '{"line1":"1 Lane","line2":"","city":"Pune","state":"Maharashtra","postal_code":"411001","unit_price_paise":1}')::text);
-- 5 halo @ 12,000.00 + 2 pebble @ 10,500.00 = 81,000.00
select t.ok((t.get('o1')::jsonb ->> 'total_paise')::bigint = 8100000, 'order total is computed from current database prices; client price fields are ignored');
select t.ok(t.get('o1')::jsonb ->> 'payment_status' = 'simulated_paid', 'payment is recorded as simulated');
select t.ok(not (t.get('o1')::jsonb -> 'shipping_address' ? 'unit_price_paise'), 'unknown address fields are not stored');
select t.ok((public.cart_get(null) ->> 'item_count')::int = 0, 'purchased cart is closed');
select t.su();
select t.ok((select inventory_quantity = 0 and purchase_count = 5 from public.products where id = :'halo'), 'inventory is reduced once');
select t.ok((select count(*) = 0 from public.admin_audit_log where table_name = 'products' and action = 'update' and actor_id = :'alice'), 'stock movement is not logged as an admin edit');

-- duplicate request with the same key: same order, nothing new
select t.login(:'alice');
select t.set('o1b', public.checkout_place_order(null, '40000000-0000-0000-0000-000000000001',
  '{"email":"alice@example.com","full_name":"Alice A","phone":"+91 99999 99999"}',
  '{"line1":"1 Lane","city":"Pune","state":"Maharashtra","postal_code":"411001"}')::text);
select t.ok(t.get('o1b')::jsonb ->> 'order_number' = t.get('o1')::jsonb ->> 'order_number' and (t.get('o1b')::jsonb ->> 'replayed')::boolean, 'same idempotency key returns the same order');
select t.su();
select t.ok((select count(*) = 1 from public.orders) and (select inventory_quantity = 3 from public.products where id = :'pebble'), 'duplicate request created no second order and no second stock change');
select t.login(:'alice');
select t.throws($$select public.checkout_place_order(null, gen_random_uuid(), '{"email":"alice@example.com","full_name":"A","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}')$$,
  '%CART_EMPTY%', 'an empty cart cannot be checked out');

-- the price snapshot stays even when the catalogue price changes later
select t.su();
update public.products set price_paise = 100 where id = :'halo';
select t.ok((select unit_price_paise = 1200000 from public.order_items oi join public.orders o on o.id = oi.order_id where oi.sku_snapshot = 'HALO-1'), 'order keeps the purchase-time price');
select t.throws($$update public.order_items set unit_price_paise = 1, line_total_paise = quantity$$, '%ORDER_ITEMS_IMMUTABLE%', 'order items cannot be rewritten');
select t.throws($$update public.orders set total_paise = 1$$, '%ORDER_IMMUTABLE_FIELDS%', 'order totals cannot be rewritten');

-- ── order privacy ──
select t.login(:'alice');
select t.ok((select count(*) = 1 from public.orders) and (select count(*) = 2 from public.order_items), 'customer sees their own order');
select t.ok(public.order_get(null, t.get('o1')::jsonb ->> 'order_number') is not null, 'customer opens their own order');
select t.throws($$update public.orders set order_status = 'delivered'$$, '%permission denied%', 'customer cannot edit orders');
select t.login(:'bob');
select t.ok((select count(*) = 0 from public.orders) and (select count(*) = 0 from public.order_items), 'another customer sees no orders');
select t.ok(public.order_get(null, t.get('o1')::jsonb ->> 'order_number') is null, 'another customer cannot open the order by its number');
select t.throws($$select public.checkout_place_order(null, '40000000-0000-0000-0000-000000000001', '{"email":"bob@example.com","full_name":"B","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}')$$,
  '%IDEMPOTENCY_KEY_CONFLICT%', 'someone else''s idempotency key does not reveal their order');
select t.guest();
select t.ok(public.order_get(t.get('g2'), t.get('o1')::jsonb ->> 'order_number') is null, 'a guest cannot open a customer order');

-- ── guest checkout + rollback on insufficient stock ──
select public.cart_add_item(t.get('g2'), :'charger', 1);
select public.cart_add_item(t.get('g2'), :'pebble', 1);
select t.su();
update public.products set inventory_quantity = 0 where id = :'charger';
select t.guest();
select t.throws($$select public.checkout_place_order(t.get('g2'), gen_random_uuid(), '{"email":"guest@example.com","full_name":"G","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}')$$,
  '%INSUFFICIENT_STOCK%', 'checkout fails when stock ran out');
select t.su();
select t.ok((select count(*) = 1 from public.orders) and (select inventory_quantity = 3 from public.products where id = :'pebble'), 'failed checkout rolled back completely');
update public.products set inventory_quantity = 1 where id = :'charger';
select t.guest();
select t.set('o2', public.checkout_place_order(t.get('g2'), '40000000-0000-0000-0000-000000000002',
  '{"email":"Guest@Example.com","full_name":"Guest","phone":"9999999999"}', '{"line1":"1 St","city":"Pune","state":"MH","postal_code":"411001"}')::text);
select t.ok((t.get('o2')::jsonb ->> 'total_paise')::bigint = 1300000, 'guest checkout succeeds with database prices');
select t.ok(public.order_get(t.get('g2'), t.get('o2')::jsonb ->> 'order_number') is not null, 'the same guest session can open its order');
select t.ok(public.order_get(t.get('g4'), t.get('o2')::jsonb ->> 'order_number') is null, 'a different guest session cannot open it');
select t.ok(public.order_get(null, t.get('o2')::jsonb ->> 'order_number') is null, 'no session, no order');
select t.login(:'bob');
select t.ok(public.order_get(null, t.get('o2')::jsonb ->> 'order_number') is null, 'a signed-in customer cannot open a guest order');
select t.su();
select t.ok((select guest_email = 'guest@example.com' and user_id is null from public.orders where idempotency_key = '40000000-0000-0000-0000-000000000002'), 'guest order stores the guest email and no user');
select t.ok((select count(*) >= 2 from public.product_events where event_type = 'purchase'), 'purchases are recorded as events');

-- ── events ──
select t.guest();
select public.log_product_event(t.get('g2'), :'pebble', 'product_view');
select public.log_product_event(null, null, 'search', '  headphones ');
select t.throws($$select public.log_product_event(null, '30000000-0000-0000-0000-000000000002', 'purchase')$$, '%INVALID_EVENT_TYPE%', 'clients cannot fake purchase events');
select t.su();
select t.ok((select count(*) = 1 from public.product_events where event_type = 'search' and search_term = 'headphones'), 'search events are stored');
