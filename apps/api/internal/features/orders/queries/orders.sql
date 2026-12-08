-- name: CountOwnedOrders :one
SELECT count(*)
FROM orders.orders AS sale
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id);

-- name: ListOwnedOrders :many
SELECT sale.id, sale.status, sale.created_at, sale.total_cents
FROM orders.orders AS sale
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id)
ORDER BY sale.created_at DESC, sale.id DESC
LIMIT sqlc.arg(page_size)::integer OFFSET sqlc.arg(page_offset)::bigint;

-- name: GetOwnedOrder :one
SELECT sale.id, sale.status, sale.created_at, sale.total_cents
FROM orders.orders AS sale
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id) AND sale.id = sqlc.arg(order_id);

-- name: ListOwnedOrderItems :many
SELECT line.id, line.product_name, line.seller_name, line.quantity, line.unit_price_cents
FROM orders.items AS line
JOIN orders.orders AS sale ON sale.id = line.order_id
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id) AND sale.id = sqlc.arg(order_id)
ORDER BY line.id;

-- name: ListOwnedOrderKeys :many
SELECT inventory.id, line.id AS order_item_id
FROM catalog.keys AS inventory
JOIN orders.items AS line ON line.id = inventory.order_item_id
JOIN orders.orders AS sale ON sale.id = line.order_id
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id) AND sale.id = sqlc.arg(order_id)
  AND sale.status = 'fulfilled' AND inventory.status = 'sold'
ORDER BY inventory.id;

-- name: CountOwnedKeys :one
SELECT count(*)
FROM catalog.keys AS inventory
JOIN orders.items AS line ON line.id = inventory.order_item_id
JOIN orders.orders AS sale ON sale.id = line.order_id
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id)
  AND sale.status = 'fulfilled' AND inventory.status = 'sold';

-- name: ListOwnedKeys :many
SELECT inventory.id, line.id AS order_item_id, sale.id AS order_id,
       line.product_name, line.seller_name, sale.created_at AS purchased_at
FROM catalog.keys AS inventory
JOIN orders.items AS line ON line.id = inventory.order_item_id
JOIN orders.orders AS sale ON sale.id = line.order_id
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id)
  AND sale.status = 'fulfilled' AND inventory.status = 'sold'
ORDER BY sale.created_at DESC, sale.id DESC, inventory.id
LIMIT sqlc.arg(page_size)::integer OFFSET sqlc.arg(page_offset)::bigint;

-- name: LockOwnedKeyForReveal :one
SELECT inventory.ciphertext, sale.id AS order_id
FROM catalog.keys AS inventory
JOIN orders.items AS line ON line.id = inventory.order_item_id
JOIN orders.orders AS sale ON sale.id = line.order_id
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
WHERE attempt.profile_id = sqlc.arg(profile_id) AND inventory.id = sqlc.arg(key_id)
  AND sale.status = 'fulfilled' AND inventory.status = 'sold'
FOR SHARE OF inventory, line, sale, attempt;

-- name: RecordKeyReveal :exec
INSERT INTO orders.key_reveal_audit (profile_id, order_id, key_id)
VALUES (sqlc.arg(profile_id), sqlc.arg(order_id), sqlc.arg(key_id));

-- name: LockOrderStatus :one
SELECT status FROM orders.orders WHERE id = sqlc.arg(order_id) FOR UPDATE;

-- name: OrderHasCompleteAllocation :one
SELECT EXISTS (
    SELECT 1 FROM orders.items AS line WHERE line.order_id = sqlc.arg(order_id)
) AND NOT EXISTS (
    SELECT 1 FROM orders.items AS line
    WHERE line.order_id = sqlc.arg(order_id)
      AND line.quantity <> (
          SELECT count(*) FROM catalog.keys AS inventory
          WHERE inventory.order_item_id = line.id AND inventory.status = 'sold'
      )
);

-- name: OrderHasSoldKeys :one
SELECT EXISTS (
    SELECT 1
    FROM orders.items AS line
    JOIN catalog.keys AS inventory ON inventory.order_item_id = line.id
    WHERE line.order_id = sqlc.arg(order_id) AND inventory.status = 'sold'
);

-- name: UpdateOrderStatus :execrows
UPDATE orders.orders
SET status = sqlc.arg(next_status)
WHERE id = sqlc.arg(order_id) AND status = 'placed';
