-- name: ListQuoteOffers :many
SELECT offer.id AS offer_id, offer.price_cents, product.slug AS product_slug,
       product.name AS product_name, product.platform, product.region, product.image_url,
       seller.slug AS seller_slug, seller.name AS seller_name,
       inventory.available_quantity
FROM catalog.offers AS offer
JOIN catalog.products AS product ON product.id = offer.product_id
JOIN catalog.sellers AS seller ON seller.id = offer.seller_id
CROSS JOIN LATERAL (
    SELECT count(*)::bigint AS available_quantity
    FROM catalog.keys AS key
    WHERE key.offer_id = offer.id AND key.status = 'available'
) AS inventory
WHERE offer.id = ANY(sqlc.arg(offer_ids)::uuid[]) AND offer.active AND product.active;

-- name: LockProfile :one
SELECT id FROM account.profiles
WHERE id = sqlc.arg(profile_id)::uuid
FOR NO KEY UPDATE;

-- name: EnsureActiveCart :exec
INSERT INTO cart.carts (profile_id)
SELECT id FROM account.profiles WHERE id = sqlc.arg(profile_id)::uuid
ON CONFLICT (profile_id) WHERE status = 'active' AND profile_id IS NOT NULL DO NOTHING;

-- name: LockActiveCart :one
SELECT id FROM cart.carts
WHERE profile_id = sqlc.arg(profile_id)::uuid AND status = 'active'
FOR UPDATE;

-- name: ListActiveCartItems :many
SELECT item.offer_id, item.quantity
FROM cart.items AS item
JOIN cart.carts AS owned_cart ON owned_cart.id = item.cart_id
WHERE owned_cart.profile_id = sqlc.arg(profile_id)::uuid AND owned_cart.status = 'active'
ORDER BY item.offer_id;

-- name: ActiveOfferExists :one
SELECT EXISTS (
    SELECT 1 FROM catalog.offers AS offer
    JOIN catalog.products AS product ON product.id = offer.product_id
    WHERE offer.id = sqlc.arg(offer_id)::uuid AND offer.active AND product.active
);

-- name: SetCartItem :exec
INSERT INTO cart.items (cart_id, offer_id, quantity)
VALUES ($1, $2, $3)
ON CONFLICT (cart_id, offer_id) DO UPDATE SET quantity = excluded.quantity;

-- name: RemoveCartItem :exec
DELETE FROM cart.items WHERE cart_id = $1 AND offer_id = $2;

-- name: GetGuestMergeFingerprint :one
SELECT selection_fingerprint FROM cart.guest_merges
WHERE profile_id = $1 AND guest_cart_id = $2;

-- name: RecordGuestMerge :exec
INSERT INTO cart.guest_merges (profile_id, guest_cart_id, selection_fingerprint)
VALUES ($1, $2, $3);

-- name: ListMergeOfferIDs :many
SELECT id FROM catalog.offers
WHERE id = ANY(sqlc.arg(offer_ids)::uuid[])
FOR KEY SHARE;

-- name: HasPendingCheckout :one
SELECT EXISTS (
    SELECT 1 FROM checkout.attempts
    WHERE profile_id = sqlc.arg(profile_id) AND status = 'pending'
      AND payment_provider IS NOT NULL
);
