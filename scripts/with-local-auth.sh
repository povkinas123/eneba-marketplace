#!/bin/sh
set -eu

if [ -z "${BETTER_AUTH_SECRET:-}" ] || [ -z "${EMAIL_HMAC_SECRET:-}" ]; then
  root=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
  secrets="$root/.env.auth.local"
  if [ ! -f "$secrets" ]; then
    (
      umask 077
      temporary=$(mktemp "$root/.env.auth.local.XXXXXX")
      trap 'rm -f "$temporary"' EXIT
      session_secret=$(openssl rand -hex 32)
      email_secret=$(openssl rand -hex 32)
      printf 'LOCAL_SESSION_SECRET=%s\nLOCAL_EMAIL_SECRET=%s\n' "$session_secret" "$email_secret" > "$temporary"
      # Publish both secrets together and keep the first file created by simultaneous launches.
      ln "$temporary" "$secrets" 2>/dev/null || test -f "$secrets"
    )
  fi
  . "$secrets"
  export BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-$LOCAL_SESSION_SECRET}"
  export EMAIL_HMAC_SECRET="${EMAIL_HMAC_SECRET:-$LOCAL_EMAIL_SECRET}"
fi

exec "$@"
