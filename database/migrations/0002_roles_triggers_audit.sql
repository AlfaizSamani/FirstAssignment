-- 0002_roles_triggers_audit.sql — role checks, signup trigger, timestamps, immutability, audit.

-- Role check used by RLS. SECURITY DEFINER so policies on user_roles do not recurse.
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- New accounts: profile + the 'customer' role. The role never comes from the browser or user metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at maintenance
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger carts_set_updated_at before update on public.carts
  for each row execute function public.set_updated_at();
create trigger cart_items_set_updated_at before update on public.cart_items
  for each row execute function public.set_updated_at();
create trigger store_settings_set_updated_at before update on public.store_settings
  for each row execute function public.set_updated_at();

-- Order items are immutable price snapshots: only the product link may be cleared
-- (when a product is deleted), nothing else may change.
create or replace function public.order_items_immutable()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.order_id is distinct from old.order_id
     or new.product_name_snapshot is distinct from old.product_name_snapshot
     or new.sku_snapshot is distinct from old.sku_snapshot
     or new.unit_price_paise is distinct from old.unit_price_paise
     or new.quantity is distinct from old.quantity
     or new.line_total_paise is distinct from old.line_total_paise
     or (new.product_id is distinct from old.product_id and new.product_id is not null) then
    raise exception 'ORDER_ITEMS_IMMUTABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.order_items_immutable() from public, anon, authenticated;

create trigger order_items_immutable before update on public.order_items
  for each row execute function public.order_items_immutable();

-- Order money columns and ownership cannot be rewritten after creation.
create or replace function public.orders_protect_totals()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.subtotal_paise is distinct from old.subtotal_paise
     or new.total_paise is distinct from old.total_paise
     or new.order_number is distinct from old.order_number
     or new.idempotency_key is distinct from old.idempotency_key
     or new.currency is distinct from old.currency
     or (new.user_id is distinct from old.user_id and new.user_id is not null) then
    raise exception 'ORDER_IMMUTABLE_FIELDS' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.orders_protect_totals() from public, anon, authenticated;

create trigger orders_protect_totals before update on public.orders
  for each row execute function public.orders_protect_totals();

-- Audit trail for catalogue, role and settings changes.
-- Stock/popularity changes made by checkout are flagged as system writes and skipped.
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('app.system_write', true), '') = 'on' then
    return new;
  end if;

  insert into public.admin_audit_log (actor_id, action, table_name, row_pk, old_data, new_data)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', (v_row ->> 'product_id') || ':' || (v_row ->> 'tag_id')),
    v_old,
    v_new
  );
  return coalesce(new, old);
end;
$$;
revoke execute on function public.audit_row_change() from public, anon, authenticated;

create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.audit_row_change();
create trigger categories_audit after insert or update or delete on public.categories
  for each row execute function public.audit_row_change();
create trigger tags_audit after insert or update or delete on public.tags
  for each row execute function public.audit_row_change();
create trigger product_tags_audit after insert or delete on public.product_tags
  for each row execute function public.audit_row_change();
create trigger user_roles_audit after insert or update or delete on public.user_roles
  for each row execute function public.audit_row_change();
create trigger store_settings_audit after update on public.store_settings
  for each row execute function public.audit_row_change();

-- Trusted admin assignment. Not callable through the API: run it from the Supabase
-- SQL editor (or with the service role) only.
--   select public.grant_admin('person@example.com');
create or replace function public.grant_admin(p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  select id into v_user_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_user_id is null then
    raise exception 'No account found for %', p_email;
  end if;
  insert into public.user_roles (user_id, role) values (v_user_id, 'admin')
  on conflict (user_id, role) do nothing;
end;
$$;

create or replace function public.revoke_admin(p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.user_roles ur
  using auth.users u
  where u.id = ur.user_id and lower(u.email) = lower(btrim(p_email)) and ur.role = 'admin';
end;
$$;

revoke execute on function public.grant_admin(text) from public, anon, authenticated;
revoke execute on function public.revoke_admin(text) from public, anon, authenticated;
grant execute on function public.grant_admin(text) to service_role;
grant execute on function public.revoke_admin(text) to service_role;
