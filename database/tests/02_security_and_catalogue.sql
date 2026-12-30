\set alice '00000000-0000-0000-0000-00000000000a'
\set bob   '00000000-0000-0000-0000-00000000000b'
\set admin '00000000-0000-0000-0000-0000000000ad'

-- ── signup: customer role only, even when metadata claims admin ──
select t.ok((select count(*) = 1 and bool_and(role = 'customer') from public.user_roles where user_id = :'alice'),
  'new user gets exactly the customer role; metadata role is ignored');
select t.ok((select full_name = 'Alice' from public.profiles where id = :'alice'), 'profile created on signup');

-- ── privilege escalation ──
select t.login(:'alice');
select t.throws($$insert into public.user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'admin')$$,
  '%permission denied%', 'customer cannot insert a role');
select t.throws($$update public.user_roles set role = 'admin'$$, '%permission denied%', 'customer cannot update roles');
select t.throws($$select public.grant_admin('alice@example.com')$$, '%permission denied%', 'customer cannot call grant_admin');
select t.ok((select count(*) = 1 from public.user_roles), 'customer sees only own role row');
select t.ok((select count(*) = 1 from public.profiles), 'customer sees only own profile');
update public.profiles set full_name = 'Hacked' where id = :'bob';
select t.su();
select t.ok((select full_name = 'Bob' from public.profiles where id = :'bob'), 'customer cannot edit another profile');
select t.login(:'alice');
select t.throws($$update public.profiles set id = gen_random_uuid()$$, '%permission denied%', 'profile id is not editable');

-- ── catalogue writes: customers and guests blocked, admin allowed ──
select t.throws($$insert into public.products (name, slug, sku, price_paise) values ('x','x','X',100)$$,
  '%row-level security%', 'customer cannot add a product');
select t.guest();
select t.throws($$insert into public.products (name, slug, sku, price_paise) values ('x','x','X',100)$$,
  '%permission denied%', 'guest cannot add a product');
select t.throws($$select public.has_role('00000000-0000-0000-0000-0000000000ad', 'admin')$$, '%permission denied%', 'guest cannot probe roles');
select t.throws($$select public._cart_json(gen_random_uuid())$$, '%permission denied%', 'internal cart reader is not callable');
select t.throws($$select public._active_cart_id('x', true)$$, '%permission denied%', 'internal cart resolver is not callable');
select t.throws($$select * from public.guest_sessions$$, '%permission denied%', 'guest sessions table is not readable');
select t.throws($$select * from public.carts$$, '%permission denied%', 'guests cannot read the carts table');
select t.throws($$select * from public.orders$$, '%permission denied%', 'guests cannot read the orders table');
select t.throws($$select * from public.product_events$$, '%permission denied%', 'guests cannot read events');

select t.login(:'admin');
insert into public.categories (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Audio', 'audio'),
  ('10000000-0000-0000-0000-000000000002', 'Desk', 'desk');
insert into public.tags (id, name, slug) values
  ('20000000-0000-0000-0000-000000000001', 'Wireless', 'wireless'),
  ('20000000-0000-0000-0000-000000000002', 'Travel', 'travel'),
  ('20000000-0000-0000-0000-000000000003', 'USB-C', 'usb-c'),
  ('20000000-0000-0000-0000-000000000004', 'Compact', 'compact'),
  ('20000000-0000-0000-0000-000000000005', 'Noise cancelling', 'noise-cancelling');
insert into public.products (id, name, slug, sku, description, category_id, price_paise, inventory_quantity, is_active) values
  ('30000000-0000-0000-0000-000000000001', 'Halo Headphones', 'halo-headphones', 'HALO-1', 'Over-ear 100% calm', '10000000-0000-0000-0000-000000000001', 1000000, 5, true),
  ('30000000-0000-0000-0000-000000000002', 'Pebble Earbuds', 'pebble-earbuds', 'PEB-1', 'Tiny buds', '10000000-0000-0000-0000-000000000001', 1050000, 5, true),
  ('30000000-0000-0000-0000-000000000003', 'Orbit Speaker', 'orbit-speaker', 'ORB-1', 'Room filling', '10000000-0000-0000-0000-000000000001', 1300000, 5, true),
  ('30000000-0000-0000-0000-000000000004', 'Desk Lamp', 'desk-lamp', 'LAMP-1', 'Warm light', '10000000-0000-0000-0000-000000000002', 5000000, 5, true),
  ('30000000-0000-0000-0000-000000000005', 'Hidden Prototype', 'hidden-prototype', 'HID-1', 'secret', '10000000-0000-0000-0000-000000000001', 1000000, 5, false),
  ('30000000-0000-0000-0000-000000000006', 'Sold Out Amp', 'sold-out-amp', 'AMP-1', 'gone', '10000000-0000-0000-0000-000000000001', 1000000, 0, true),
  ('30000000-0000-0000-0000-000000000007', 'Last One Charger', 'last-one-charger', 'CHG-1', 'one left', '10000000-0000-0000-0000-000000000002', 250000, 1, true);
select public.admin_set_product_tags('30000000-0000-0000-0000-000000000001',
  array['20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000005']::uuid[]);
select public.admin_set_product_tags('30000000-0000-0000-0000-000000000002',
  array['20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002']::uuid[]);
select public.admin_set_product_tags('30000000-0000-0000-0000-000000000003',
  array['20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000005']::uuid[]);

select t.throws($$update public.products set price_paise = -5 where sku = 'HALO-1'$$, '%check constraint%', 'negative price rejected by the database');
select t.throws($$update public.products set price_paise = 0 where sku = 'HALO-1'$$, '%check constraint%', 'zero price rejected');
select t.throws($$update public.products set inventory_quantity = -1 where sku = 'HALO-1'$$, '%check constraint%', 'negative stock rejected');
select t.throws($$update public.products set slug = 'Bad Slug' where sku = 'HALO-1'$$, '%check constraint%', 'malformed slug rejected');
select t.throws($$update public.products set image_path = 'https://evil.example/x.png' where sku = 'HALO-1'$$, '%check constraint%', 'external image URL rejected');
select t.ok((select count(*) = 7 from public.products), 'admin sees inactive products');
select t.ok((select count(*) >= 7 from public.admin_audit_log where table_name = 'products' and action = 'insert' and actor_id = :'admin'),
  'product inserts are audited with the acting admin');

select t.login(:'alice');
select t.throws($$select public.admin_set_product_tags('30000000-0000-0000-0000-000000000001', '{}')$$, '%FORBIDDEN%', 'customer cannot change product tags');
select t.ok((select count(*) = 0 from public.admin_audit_log), 'customer cannot read the audit log');
select t.ok((select count(*) = 6 from public.products), 'customer sees active products only');
update public.products set price_paise = 1 where sku = 'HALO-1';
delete from public.products where sku = 'HALO-1';
select t.su();
select t.ok((select price_paise = 1000000 from public.products where sku = 'HALO-1'), 'customer cannot change a price or delete a product');

-- ── catalogue reads and search ──
select t.guest();
select t.ok((select count(*) = 6 from public.products), 'guest sees active products only');
select t.ok(public.product_get('hidden-prototype') is null, 'inactive product has no public detail');
select t.ok((public.search_products() ->> 'total')::int = 6, 'search lists only active products');
select t.ok((public.search_products(p_search => 'hALo') ->> 'total')::int = 1, 'search is case-insensitive');
select t.ok((public.search_products(p_search => '100%') ->> 'total')::int = 1, 'percent sign is matched literally');
select t.ok((public.search_products(p_search => '%') ->> 'total')::int = 1, 'a bare wildcard does not match everything');
select t.ok((public.search_products(p_search => $$' OR 1=1; drop table products; --$$) ->> 'total')::int = 0, 'SQL injection text is just a search term');
select t.ok((public.search_products(p_category => 'desk') ->> 'total')::int = 2, 'category filter');
select t.ok((public.search_products(p_tags => array['usb-c']) ->> 'total')::int = 2, 'tag filter');
select t.ok((public.search_products(p_min_price_paise => 1040000, p_max_price_paise => 1300000) ->> 'total')::int = 2, 'price range filter');
select t.ok(public.search_products(p_sort => 'price_asc') -> 'items' -> 0 ->> 'slug' = 'last-one-charger', 'sort by price ascending');
select t.ok(public.search_products(p_sort => 'price_desc') -> 'items' -> 0 ->> 'slug' = 'desk-lamp', 'sort by price descending');
select t.ok(public.search_products(p_sort => 'price_paise; drop table products') ->> 'sort' = 'newest', 'unknown sort falls back to newest');
select t.ok((public.search_products(p_page_size => 100000) ->> 'page_size')::int = 48, 'page size is clamped');
select t.ok(jsonb_array_length(public.search_products(p_page => 2, p_page_size => 4) -> 'items') = 2, 'pagination returns the second page');
select t.ok(public.search_products() -> 'items' -> 0 ? 'description' = false, 'listing does not ship full descriptions');

-- ── recommendations (weights: category 5, tag 3 capped at 9, price 3/2/1) ──
select t.set('rec', public.get_recommendations('30000000-0000-0000-0000-000000000001', 10)::text);
select t.ok((select count(*) = 0 from jsonb_array_elements(t.get('rec')::jsonb) e
  where e ->> 'slug' in ('halo-headphones', 'hidden-prototype', 'sold-out-amp')), 'excludes itself, inactive and out-of-stock products');
-- Pebble: category 5 + 2 tags 6 + price within 10% (5%) 3 = 14
select t.ok((select (e ->> 'score')::numeric = 14 from jsonb_array_elements(t.get('rec')::jsonb) e where e ->> 'slug' = 'pebble-earbuds'),
  'category + 2 shared tags + 10% price band = 14');
-- Orbit: category 5 + 5 tags capped at 9 + price within 35% (30%) 1 = 15
select t.ok((select (e ->> 'score')::numeric = 15 from jsonb_array_elements(t.get('rec')::jsonb) e where e ->> 'slug' = 'orbit-speaker'),
  'tag contribution is capped and only one price band is awarded');
select t.ok(t.get('rec')::jsonb -> 0 ->> 'slug' = 'orbit-speaker', 'highest score ranks first');
select t.ok((select (e ->> 'is_fallback')::boolean and (e ->> 'score')::numeric = 0
  from jsonb_array_elements(t.get('rec')::jsonb) e where e ->> 'slug' = 'desk-lamp'), 'unrelated product appears only as a popular fallback');
select t.ok((select jsonb_array_length(e -> 'reasons') = 3 from jsonb_array_elements(t.get('rec')::jsonb) e where e ->> 'slug' = 'pebble-earbuds'),
  'each score comes with its reasons');
select t.ok(jsonb_array_length(public.get_recommendations('30000000-0000-0000-0000-000000000001', 1)) = 1, 'result limit is respected');
select t.ok(jsonb_array_length(public.get_recommendations('30000000-0000-0000-0000-000000000001', 999)) <= 12, 'result limit is clamped');

-- ── storage: only admins write product images ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('other-bucket', 'other-bucket', false, 5242880, array['image/png']);

select t.login(:'alice');
select t.throws($$insert into storage.objects (bucket_id, name) values ('product-images', 'x.png')$$, '%row-level security%', 'customer cannot upload a product image');
select t.guest();
select t.throws($$insert into storage.objects (bucket_id, name) values ('product-images', 'x.png')$$, '%row-level security%', 'guest cannot upload a product image');
select t.login(:'admin');
insert into storage.objects (bucket_id, name) values ('product-images', 'products/ok.png');
insert into storage.objects (bucket_id, name) values ('product-images', 'products/delete-me.png');
select t.throws($$insert into storage.objects (bucket_id, name) values ('other-bucket', 'products/denied.png')$$,
  '%row-level security%', 'admin cannot upload to another bucket through the product-image policy');
update storage.objects set name = 'products/updated.png'
where bucket_id = 'product-images' and name = 'products/ok.png';
delete from storage.objects
where bucket_id = 'product-images' and name = 'products/delete-me.png';
select t.su();
select t.ok((select count(*) = 1 from storage.objects where bucket_id = 'product-images' and name = 'products/updated.png'),
  'admin can update a product image');
select t.ok((select count(*) = 0 from storage.objects where bucket_id = 'product-images' and name = 'products/delete-me.png'),
  'admin can delete a product image');
select t.ok((select count(*) = 0 from storage.objects where bucket_id = 'other-bucket'),
  'product-image policies do not modify another bucket');

-- A signing request may read a product path; ordinary list and non-product reads are blocked.
select t.guest();
select set_config('storage.operation', 'storage.object.sign', false);
select t.ok((select count(*) = 1 from storage.objects where bucket_id = 'product-images' and name = 'products/updated.png'),
  'anonymous signing can read a product image');
select t.ok((select count(*) = 0 from storage.objects where bucket_id = 'product-images' and name = 'outside/not-a-product.png'),
  'anonymous signing cannot read paths outside products');
select set_config('storage.operation', 'storage.object.list', false);
select t.ok((select count(*) = 0 from storage.objects where bucket_id = 'product-images'),
  'anonymous cannot list product images');

select t.login(:'alice');
select set_config('storage.operation', 'storage.object.list', false);
select t.ok((select count(*) = 0 from storage.objects where bucket_id = 'product-images'),
  'authenticated customer cannot list product images');
select t.su();
