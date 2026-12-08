#!/bin/sh
set -eu

if [ -z "${ORDER_KEYS_SECRET:-}" ]; then
  root=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
  secrets="$root/.env.orders.local"
  if [ ! -f "$secrets" ]; then
    (
      umask 077
      temporary=$(mktemp "$root/.env.orders.local.XXXXXX")
      trap 'rm -f "$temporary"' EXIT
      order_keys_secret=$(openssl rand -base64 32)
      printf 'ORDER_KEYS_SECRET=%s\n' "$order_keys_secret" > "$temporary"
      ln "$temporary" "$secrets" 2>/dev/null || test -f "$secrets"
    )
  fi
  . "$secrets"
  export ORDER_KEYS_SECRET
fi

exec "$@"
