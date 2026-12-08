-- name: ListActiveProductOffers :many
SELECT offer.id, offer.price_cents,
       seller.slug AS seller_slug, seller.name AS seller_name, seller.rating_hundredths,
       inventory.stock, history.sales
FROM catalog.offers AS offer
JOIN catalog.sellers AS seller ON seller.id = offer.seller_id
CROSS JOIN LATERAL (
    SELECT count(*)::bigint AS stock
    FROM catalog.keys AS key
    WHERE key.offer_id = offer.id AND key.status = 'available'
) AS inventory
CROSS JOIN LATERAL (
    SELECT coalesce(sum(item.quantity), 0)::bigint AS sales
    FROM catalog.offers AS sold_offer
    JOIN orders.items AS item ON item.offer_id = sold_offer.id
    JOIN orders.orders AS sale ON sale.id = item.order_id
    JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
    WHERE sold_offer.seller_id = seller.id AND attempt.status = 'completed' AND sale.status IN ('placed', 'fulfilled')
) AS history
WHERE offer.product_id = $1 AND offer.active
ORDER BY offer.price_cents, seller.slug, offer.id;
