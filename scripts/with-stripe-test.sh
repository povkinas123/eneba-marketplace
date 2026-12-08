#!/bin/sh
set -eu

case "${STRIPE_SECRET_KEY:-}" in
  sk_test_?*) ;;
  *) printf '%s\n' 'STRIPE_SECRET_KEY must be a sandbox key (sk_test_).' >&2; exit 1 ;;
esac
case "${STRIPE_PUBLISHABLE_KEY:-}" in
  pk_test_?*) ;;
  *) printf '%s\n' 'STRIPE_PUBLISHABLE_KEY must be a sandbox key (pk_test_).' >&2; exit 1 ;;
esac

export PAYMENT_PROVIDER=stripe COMPOSE_PROFILES=stripe
# Match the account and device name used by the forwarding process. Capture
# the signing secret in the runtime environment before starting the API.
if ! STRIPE_WEBHOOK_SECRET=$(docker compose run --rm --no-deps -T --entrypoint stripe stripe-cli \
  listen --skip-update --color off --device-name eneba-checkout --print-secret 2>/dev/null); then
  printf '%s\n' 'Could not retrieve the Stripe sandbox listener signing secret.' >&2
  exit 1
fi
case "$STRIPE_WEBHOOK_SECRET" in
  whsec_?*) ;;
  *) printf '%s\n' 'Stripe CLI did not return a listener signing secret.' >&2; exit 1 ;;
esac
export STRIPE_WEBHOOK_SECRET

exec "$@"
