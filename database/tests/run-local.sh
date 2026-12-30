#!/usr/bin/env bash
# Runs the migrations and the SQL tests against a throwaway local PostgreSQL.
# Requires: initdb, pg_ctl, psql (PostgreSQL 15+). Nothing here touches your Supabase project.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DATA="$(mktemp -d /tmp/fa-pg.XXXXXX)"
PORT="${FA_TEST_PG_PORT:-54329}"
RUNAS=()
if [ "$(id -u)" = "0" ]; then
  # PostgreSQL refuses to run as root.
  chown nobody "$DATA"; chmod 700 "$DATA"
  RUNAS=(setpriv --reuid=65534 --regid=65534 --clear-groups)
fi
cleanup() { "${RUNAS[@]}" pg_ctl -D "$DATA" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

"${RUNAS[@]}" initdb -D "$DATA" -U postgres --auth=trust >/dev/null
"${RUNAS[@]}" pg_ctl -D "$DATA" -o "-p $PORT -k /tmp -c listen_addresses=''" -l "$DATA/log" -w start >/dev/null
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h /tmp -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -f "$HERE/00_supabase_stub.sql"
for f in "$HERE"/../migrations/*.sql; do
  echo "migrate: $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
for f in "$HERE"/0[1-9]_*.sql; do
  echo "test: $(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null
done
if [ -x "$HERE/concurrency.sh" ]; then
  echo "test: concurrency.sh"
  FA_PSQL="${PSQL[*]}" "$HERE/concurrency.sh"
fi
echo "ALL DATABASE TESTS PASSED"
