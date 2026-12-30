-- 0001_schema.sql — First Assignment: types, tables, constraints, indexes.
-- Apply in filename order. Safe to run once on an empty Supabase project.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.app_role as enum ('customer', 'admin');

-- ───────────────────────── identity ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

-- ───────────────────────── catalogue ─────────────────────────
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  description text not null default '' check (char_length(description) <= 2000),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 160),
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{1,64}$'),
  description text not null default '' check (char_length(description) <= 5000),
  category_id uuid references public.categories (id) on delete set null,
  -- Money is stored as integer paise. Never floating point.
  price_paise integer not null check (price_paise between 1 and 1000000000),
  original_price_paise integer check (original_price_paise is null or original_price_paise between price_paise and 1000000000),
  inventory_quantity integer not null default 0 check (inventory_quantity between 0 and 1000000),
  image_path text check (image_path is null or (char_length(image_path) <= 500 and image_path !~ '(^/|\.\.|://)')),
  is_active boolean not null default false,
  -- Maintained by checkout; used for "popular" sorting and recommendations.
  purchase_count integer not null default 0 check (purchase_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60)
);

create table public.product_tags (
  product_id uuid not null references public.products (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  primary key (product_id, tag_id)
);

-- ───────────────────────── guest sessions & carts ─────────────────────────
create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  -- SHA-256 hex of the raw token. The raw token only ever lives in the visitor's HttpOnly cookie.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  guest_session_id uuid references public.guest_sessions (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'converted', 'merged', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- exactly one owner
  constraint carts_exactly_one_owner check ((user_id is null) <> (guest_session_id is null))
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity integer not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

-- ───────────────────────── orders ─────────────────────────
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references public.profiles (id) on delete set null,
  -- Lets the same browser re-open its own guest order; never looked up by email.
  guest_session_id uuid references public.guest_sessions (id) on delete set null,
  guest_email text check (guest_email is null or char_length(guest_email) <= 254),
  order_status text not null default 'confirmed'
    check (order_status in ('confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  payment_status text not null default 'simulated_paid'
    check (payment_status in ('simulated_paid', 'pending', 'failed', 'refunded')),
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  total_paise bigint not null check (total_paise >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  shipping_address_snapshot jsonb not null,
  idempotency_key uuid not null unique,
  created_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name_snapshot text not null,
  sku_snapshot text not null,
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity > 0),
  line_total_paise bigint not null,
  constraint order_items_line_total check (line_total_paise = unit_price_paise::bigint * quantity)
);

-- ───────────────────────── events, settings, audit ─────────────────────────
create table public.product_events (
  id bigint generated always as identity primary key,
  user_id uuid,
  guest_session_id uuid references public.guest_sessions (id) on delete set null,
  product_id uuid references public.products (id) on delete cascade,
  event_type text not null check (event_type in ('product_view', 'add_to_cart', 'purchase', 'search')),
  search_term text check (search_term is null or char_length(search_term) <= 100),
  created_at timestamptz not null default now(),
  constraint product_events_target check (product_id is not null or event_type = 'search')
);

-- One-row configuration table (guest session lifetime, cart limits, recommendation weights).
create table public.store_settings (
  id boolean primary key default true check (id),
  guest_session_ttl_days integer not null default 30 check (guest_session_ttl_days between 1 and 365),
  max_quantity_per_item integer not null default 10 check (max_quantity_per_item between 1 and 99),
  rec_weight_same_category numeric(6,2) not null default 5 check (rec_weight_same_category >= 0),
  rec_weight_shared_tag numeric(6,2) not null default 3 check (rec_weight_shared_tag >= 0),
  rec_max_tag_score numeric(6,2) not null default 9 check (rec_max_tag_score >= 0),
  rec_price_within_10 numeric(6,2) not null default 3 check (rec_price_within_10 >= 0),
  rec_price_within_20 numeric(6,2) not null default 2 check (rec_price_within_20 >= 0),
  rec_price_within_35 numeric(6,2) not null default 1 check (rec_price_within_35 >= 0),
  rec_weight_popularity_max numeric(6,2) not null default 2 check (rec_weight_popularity_max >= 0),
  rec_weight_recent_max numeric(6,2) not null default 2 check (rec_weight_recent_max >= 0),
  rec_recent_days integer not null default 30 check (rec_recent_days between 1 and 365),
  rec_default_limit integer not null default 4 check (rec_default_limit between 1 and 12),
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (true);

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_pk text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- ───────────────────────── indexes ─────────────────────────
create index user_roles_user_id_idx on public.user_roles (user_id);

-- product search (case-insensitive substring), category, tag, listing sorts
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create index products_description_trgm_idx on public.products using gin (description extensions.gin_trgm_ops);
create index products_category_id_idx on public.products (category_id);
create index products_active_created_idx on public.products (created_at desc, id) where is_active;
create index products_active_price_idx on public.products (price_paise, id) where is_active;
create index products_active_popular_idx on public.products (purchase_count desc, created_at desc) where is_active;
create index product_tags_tag_id_idx on public.product_tags (tag_id);

-- cart ownership: at most one active cart per owner
create unique index carts_one_active_per_user on public.carts (user_id) where status = 'active' and user_id is not null;
create unique index carts_one_active_per_guest on public.carts (guest_session_id) where status = 'active' and guest_session_id is not null;
create index carts_user_id_idx on public.carts (user_id);
create index carts_guest_session_id_idx on public.carts (guest_session_id);
create index cart_items_product_id_idx on public.cart_items (product_id);

-- order ownership
create index orders_user_created_idx on public.orders (user_id, created_at desc);
create index orders_guest_session_idx on public.orders (guest_session_id);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);

-- guest session lookup is served by the unique index on token_hash
create index guest_sessions_expires_at_idx on public.guest_sessions (expires_at);

-- event retrieval
create index product_events_product_type_created_idx on public.product_events (product_id, event_type, created_at desc);
create index product_events_user_created_idx on public.product_events (user_id, created_at desc);
create index product_events_guest_session_idx on public.product_events (guest_session_id);
create index product_events_type_created_idx on public.product_events (event_type, created_at desc);

create index admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
