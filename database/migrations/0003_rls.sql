-- 0003_rls.sql — grants and Row Level Security for every table.
-- Rule of thumb: the browser may READ what a policy allows; carts, orders, sessions and
-- events are only ever WRITTEN by the functions in 0004–0006.

-- Start from nothing for API roles, then grant narrowly.
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.tags enable row level security;
alter table public.product_tags enable row level security;
alter table public.guest_sessions enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.product_events enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_audit_log enable row level security;

-- profiles: own row only; only full_name is editable.
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- user_roles: read own (admins read all). No write policy at all: roles change only
-- through handle_new_user() and grant_admin()/revoke_admin().
grant select on public.user_roles to authenticated;
create policy "user_roles: read own" on public.user_roles
  for select to authenticated using (user_id = auth.uid());
create policy "user_roles: admins read all" on public.user_roles
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

-- categories / tags: public read, admin write.
grant select on public.categories, public.tags to anon, authenticated;
grant insert, update, delete on public.categories, public.tags to authenticated;
create policy "categories: public read" on public.categories
  for select to anon, authenticated using (true);
create policy "categories: admin insert" on public.categories
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "categories: admin update" on public.categories
  for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "categories: admin delete" on public.categories
  for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

create policy "tags: public read" on public.tags
  for select to anon, authenticated using (true);
create policy "tags: admin insert" on public.tags
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "tags: admin update" on public.tags
  for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "tags: admin delete" on public.tags
  for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

-- products: the public sees active products only; admins see and manage everything.
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
create policy "products: public read active" on public.products
  for select to anon using (is_active);
create policy "products: signed-in read active, admins read all" on public.products
  for select to authenticated using (is_active or public.has_role(auth.uid(), 'admin'));
create policy "products: admin insert" on public.products
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "products: admin update" on public.products
  for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy "products: admin delete" on public.products
  for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

-- product_tags: visible when the product is visible; admin write.
grant select on public.product_tags to anon, authenticated;
grant insert, delete on public.product_tags to authenticated;
create policy "product_tags: public read for active products" on public.product_tags
  for select to anon
  using (exists (select 1 from public.products p where p.id = product_id and p.is_active));
create policy "product_tags: signed-in read" on public.product_tags
  for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy "product_tags: admin insert" on public.product_tags
  for insert to authenticated with check (public.has_role(auth.uid(), 'admin'));
create policy "product_tags: admin delete" on public.product_tags
  for delete to authenticated using (public.has_role(auth.uid(), 'admin'));

-- guest_sessions: no grants and no policies. Reachable only through SECURITY DEFINER
-- functions that receive the raw token and compare its hash.

-- carts / cart_items: a signed-in customer may read their own; all writes go through functions.
grant select on public.carts, public.cart_items to authenticated;
create policy "carts: read own" on public.carts
  for select to authenticated using (user_id = auth.uid());
create policy "cart_items: read own" on public.cart_items
  for select to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));

-- orders / order_items: read own (admins read all); created only by checkout_place_order().
grant select on public.orders, public.order_items to authenticated;
create policy "orders: read own" on public.orders
  for select to authenticated using (user_id = auth.uid());
create policy "orders: admins read all" on public.orders
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "order_items: read own" on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy "order_items: admins read all" on public.order_items
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

-- product_events / admin_audit_log: admin read only; written by functions and triggers.
grant select on public.product_events, public.admin_audit_log to authenticated;
create policy "product_events: admins read" on public.product_events
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "admin_audit_log: admins read" on public.admin_audit_log
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));

-- store_settings: admin read and update (functions read it with definer rights).
grant select, update on public.store_settings to authenticated;
create policy "store_settings: admins read" on public.store_settings
  for select to authenticated using (public.has_role(auth.uid(), 'admin'));
create policy "store_settings: admins update" on public.store_settings
  for update to authenticated using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
