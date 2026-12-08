#!/bin/sh
set -eu

case "${STRIPE_API_KEY:-}" in
  sk_test_?*) ;;
  *) printf '%s\n' 'Stripe CLI requires a sandbox API key.' >&2; exit 1 ;;
esac

state=$(mktemp -d)
ready=/tmp/stripe-listener-ready
rm -f "$ready"
mkfifo "$state/output"

# The Stripe CLI prints its signing secret when the listener is ready.
# Consume its output without sending the secret to the Compose logs.
stripe listen --skip-update --color off --device-name eneba-checkout \
  --events-from @self \
  --events payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled \
  --forward-to http://api:8080/v1/webhooks/stripe >"$state/output" 2>&1 &
listener=$!
trap 'kill "$listener" 2>/dev/null || true' INT TERM
trap 'rm -rf "$state"; rm -f "$ready"' EXIT

while IFS= read -r line; do
  case "$line" in
    *"Ready!"*) touch "$ready" ;;
    *"reconnecting"*) rm -f "$ready" ;;
  esac
done <"$state/output"

if wait "$listener"; then
  exit 0
fi
printf '%s\n' 'Stripe CLI listener exited before forwarding could continue.' >&2
exit 1
