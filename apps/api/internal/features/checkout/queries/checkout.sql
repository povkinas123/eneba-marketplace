-- name: LockProfile :one
SELECT id FROM account.profiles
WHERE id = sqlc.arg(profile_id)
FOR NO KEY UPDATE;

-- name: LockActiveCart :one
SELECT id FROM cart.carts
WHERE profile_id = sqlc.arg(profile_id) AND status = 'active'
FOR UPDATE;

-- name: LockCart :one
SELECT id FROM cart.carts
WHERE id = sqlc.arg(cart_id)
FOR UPDATE;

-- name: CurrentLines :many
SELECT selection.offer_id, selection.quantity, offer.price_cents, product.name AS product_name,
    seller.name AS seller_name,
    (offer.active AND product.active AND
     selection.quantity <= (SELECT count(*) FROM catalog.keys AS available
                            WHERE available.offer_id = offer.id AND available.status = 'available'))::bool AS available
FROM cart.carts AS owned_cart
JOIN cart.items AS selection ON selection.cart_id = owned_cart.id
JOIN catalog.offers AS offer ON offer.id = selection.offer_id
JOIN catalog.products AS product ON product.id = offer.product_id
JOIN catalog.sellers AS seller ON seller.id = offer.seller_id
WHERE owned_cart.profile_id = sqlc.arg(profile_id) AND owned_cart.status = 'active'
ORDER BY selection.offer_id;

-- name: LockedLines :many
SELECT selection.offer_id, selection.quantity, offer.price_cents, product.name AS product_name,
    seller.name AS seller_name, (offer.active AND product.active)::bool AS available
FROM cart.items AS selection
JOIN catalog.offers AS offer ON offer.id = selection.offer_id
JOIN catalog.products AS product ON product.id = offer.product_id
JOIN catalog.sellers AS seller ON seller.id = offer.seller_id
WHERE selection.cart_id = sqlc.arg(cart_id)
ORDER BY selection.offer_id
FOR SHARE OF offer, product, seller;

-- name: CurrentAttempt :one
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.profile_id = sqlc.arg(profile_id) AND p.status = 'pending' AND p.payment_provider IS NOT NULL;

-- name: ReplayAttempt :one
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.profile_id = sqlc.arg(profile_id) AND p.payment_provider IS NOT NULL
    AND (p.idempotency_key = sqlc.arg(idempotency_key) OR p.id = sqlc.arg(idempotency_key)::text::uuid)
ORDER BY (p.idempotency_key = sqlc.arg(idempotency_key)) DESC
LIMIT 1;

-- name: OwnedAttempt :one
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.profile_id = sqlc.arg(profile_id) AND p.id = sqlc.arg(attempt_id) AND p.payment_provider IS NOT NULL;

-- name: LockedAttempt :one
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.id = sqlc.arg(attempt_id) AND p.payment_provider IS NOT NULL
FOR UPDATE OF p;

-- name: AttemptByIntent :one
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.payment_provider = sqlc.arg(payment_provider) AND p.payment_intent_id = sqlc.arg(payment_intent_id);

-- name: CreateAttempt :one
INSERT INTO checkout.attempts (
    cart_id, profile_id, idempotency_key, payment_provider, request_fingerprint, reservation_expires_at
) VALUES (
    sqlc.arg(cart_id), sqlc.arg(profile_id), sqlc.arg(idempotency_key),
    sqlc.arg(payment_provider), sqlc.arg(request_fingerprint), now() + interval '15 minutes'
)
RETURNING id, reservation_expires_at;

-- name: CreateOrder :one
INSERT INTO orders.orders (checkout_attempt_id, total_cents)
VALUES (sqlc.arg(attempt_id), sqlc.arg(total_cents))
RETURNING id;

-- name: CreateItem :exec
INSERT INTO orders.items (order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
VALUES (sqlc.arg(order_id), sqlc.arg(offer_id), sqlc.arg(product_name), sqlc.arg(seller_name),
    sqlc.arg(quantity), sqlc.arg(unit_price_cents));

-- name: SnapshotLines :many
SELECT offer_id, quantity, unit_price_cents, product_name, seller_name
FROM orders.items WHERE order_id = sqlc.arg(order_id)
ORDER BY offer_id;

-- name: LockAvailableKeys :many
SELECT id, ciphertext
FROM catalog.keys
WHERE offer_id = sqlc.arg(offer_id) AND status = 'available'
ORDER BY id
LIMIT sqlc.arg(quantity)::integer FOR UPDATE SKIP LOCKED;

-- name: ReserveKeys :execrows
UPDATE catalog.keys
SET status = 'reserved', reserved_by_checkout_id = sqlc.arg(attempt_id), reserved_until = sqlc.arg(expires_at)
WHERE id = ANY(sqlc.arg(key_ids)::uuid[]) AND status = 'available';

-- name: BindIntent :execrows
UPDATE checkout.attempts SET payment_intent_id = sqlc.arg(intent_id)
WHERE id = sqlc.arg(attempt_id) AND status = 'pending' AND reservation_expires_at > now()
    AND NOT cancellation_requested
    AND (payment_intent_id IS NULL OR payment_intent_id = sqlc.arg(intent_id));

-- name: RequestCancellation :exec
UPDATE checkout.attempts SET cancellation_requested = true
WHERE id = sqlc.arg(attempt_id) AND status = 'pending';

-- name: SetDeclined :exec
UPDATE checkout.attempts SET payment_declined = true
WHERE id = sqlc.arg(attempt_id) AND status = 'pending';

-- name: FinishAttempt :exec
UPDATE checkout.attempts SET status = sqlc.arg(status)
WHERE id = sqlc.arg(attempt_id) AND status = 'pending';

-- name: CloseCart :exec
UPDATE cart.carts SET status = 'checked_out' WHERE id = sqlc.arg(cart_id) AND status = 'active';

-- name: SellReservedKeys :exec
UPDATE catalog.keys AS inventory
SET status = 'sold', reserved_by_checkout_id = NULL, reserved_until = NULL, order_item_id = line.id
FROM orders.items AS line
WHERE inventory.status = 'reserved' AND inventory.reserved_by_checkout_id = sqlc.arg(attempt_id)
    AND inventory.offer_id = line.offer_id AND line.order_id = sqlc.arg(order_id);

-- name: ReleaseReservedKeys :exec
UPDATE catalog.keys SET status = 'available', reserved_by_checkout_id = NULL, reserved_until = NULL
WHERE status = 'reserved' AND reserved_by_checkout_id = sqlc.arg(attempt_id);

-- name: DueAttempts :many
SELECT p.id, p.profile_id, p.cart_id, p.status, p.payment_provider, p.payment_intent_id,
    p.payment_declined, p.cancellation_requested, p.request_fingerprint, p.reservation_expires_at, o.id AS order_id, o.total_cents
FROM checkout.attempts AS p JOIN orders.orders AS o ON o.checkout_attempt_id = p.id
WHERE p.status = 'pending' AND p.payment_provider = sqlc.arg(payment_provider)
    AND (p.reservation_expires_at <= now() OR p.cancellation_requested)
ORDER BY p.reservation_expires_at, p.id
LIMIT 32;

-- name: RecordEvent :execrows
INSERT INTO checkout.stripe_events (provider, event_id, event_type, payment_intent_id)
VALUES (sqlc.arg(provider), sqlc.arg(event_id), sqlc.arg(event_type), sqlc.arg(payment_intent_id))
ON CONFLICT DO NOTHING;

-- name: HasEvent :one
SELECT EXISTS (
    SELECT 1 FROM checkout.stripe_events WHERE provider = sqlc.arg(provider) AND event_id = sqlc.arg(event_id)
);

-- name: QueueDelivery :exec
INSERT INTO checkout.delivery_outbox (order_id, recipient)
SELECT sqlc.arg(order_id), owner.email
FROM account.profiles AS profile JOIN auth."user" AS owner ON owner.id = profile.auth_user_id
WHERE profile.id = sqlc.arg(profile_id) AND owner."emailVerified"
ON CONFLICT DO NOTHING;

-- name: ClaimDelivery :one
UPDATE checkout.delivery_outbox
SET available_at = now() + interval '1 minute'
WHERE order_id = (
    SELECT order_id FROM checkout.delivery_outbox
    WHERE sent_at IS NULL AND available_at <= now()
    ORDER BY available_at, order_id
    LIMIT 1 FOR UPDATE SKIP LOCKED
)
RETURNING order_id, recipient;

-- name: MarkDelivered :exec
UPDATE checkout.delivery_outbox SET sent_at = now() WHERE order_id = sqlc.arg(order_id);
