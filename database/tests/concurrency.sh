#!/usr/bin/env bash
# Concurrency checks: run by run-local.sh after the SQL tests (uses its seeded data).
set -euo pipefail
read -r -a PSQL <<< "$FA_PSQL"
q() { "${PSQL[@]}" -At -c "$1"; }
as_guest="select set_config('role','anon',false);"
ADDR="'{\"email\":\"c@example.com\",\"full_name\":\"C\",\"phone\":\"9999999999\"}', '{\"line1\":\"1 St\",\"city\":\"Pune\",\"state\":\"MH\",\"postal_code\":\"411001\"}'"
LAMP=30000000-0000-0000-0000-000000000004

# 1. Eight guests each want 1 lamp; only 3 are left.
q "update public.products set inventory_quantity = 3, purchase_count = 0 where id = '$LAMP'" >/dev/null
before=$(q "select count(*) from public.orders")
tokens=()
for i in $(seq 1 8); do
  tok=$(q "$as_guest select public.guest_session_create() ->> 'token'" | tail -1)
  q "$as_guest select public.cart_add_item('$tok', '$LAMP', 1)" >/dev/null
  tokens+=("$tok")
done
for tok in "${tokens[@]}"; do
  ( q "$as_guest select public.checkout_place_order('$tok', gen_random_uuid(), $ADDR)" >/dev/null 2>&1 || true ) &
done
wait
sold=$(( $(q "select count(*) from public.orders") - before ))
left=$(q "select inventory_quantity from public.products where id = '$LAMP'")
[ "$sold" = "3" ] && [ "$left" = "0" ] || { echo "TEST FAILED: oversell check (sold=$sold left=$left)"; exit 1; }
echo "  ok: 8 concurrent buyers, 3 in stock -> exactly 3 orders, stock 0"

# 2. The same checkout request fired 6 times at once (double click / retry storm).
q "update public.products set inventory_quantity = 5 where id = '$LAMP'" >/dev/null
tok=$(q "$as_guest select public.guest_session_create() ->> 'token'" | tail -1)
q "$as_guest select public.cart_add_item('$tok', '$LAMP', 2)" >/dev/null
before=$(q "select count(*) from public.orders")
for i in $(seq 1 6); do
  ( q "$as_guest select public.checkout_place_order('$tok', '50000000-0000-0000-0000-000000000001', $ADDR)" >/dev/null 2>&1 || true ) &
done
wait
made=$(( $(q "select count(*) from public.orders") - before ))
left=$(q "select inventory_quantity from public.products where id = '$LAMP'")
[ "$made" = "1" ] && [ "$left" = "3" ] || { echo "TEST FAILED: duplicate checkout (orders=$made left=$left)"; exit 1; }
echo "  ok: 6 simultaneous identical checkouts -> 1 order, stock reduced once"

# 3. Five requests add to the same cart at once.
tok=$(q "$as_guest select public.guest_session_create() ->> 'token'" | tail -1)
for i in $(seq 1 5); do
  ( q "$as_guest select public.cart_add_item('$tok', '$LAMP', 1)" >/dev/null 2>&1 || true ) &
done
wait
qty=$(q "$as_guest select public.cart_get('$tok') ->> 'item_count'" | tail -1)
[ "$qty" = "3" ] || { echo "TEST FAILED: concurrent cart updates (qty=$qty, expected 3 = stock)"; exit 1; }
echo "  ok: 5 concurrent adds to one cart -> quantity 3 (capped at stock, no lost updates)"

# 4. Two admins-level updates to one product at once: both apply, row stays valid.
( q "update public.products set inventory_quantity = inventory_quantity + 10 where id = '$LAMP'" >/dev/null ) &
( q "update public.products set inventory_quantity = inventory_quantity + 5 where id = '$LAMP'" >/dev/null ) &
wait
left=$(q "select inventory_quantity from public.products where id = '$LAMP'")
[ "$left" = "18" ] || { echo "TEST FAILED: simultaneous product updates (stock=$left)"; exit 1; }
echo "  ok: simultaneous stock updates both applied"
