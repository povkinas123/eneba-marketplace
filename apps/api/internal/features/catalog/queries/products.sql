-- name: GetActiveProductBySlug :one
SELECT product.id, product.slug, product.name, product.platform, product.region,
       product.image_url, product.kind, product.description, product.activation_steps,
       coalesce(cheapest.price_cents, -1)::bigint AS price_cents
FROM catalog.products AS product
LEFT JOIN LATERAL (
    SELECT offer.price_cents
    FROM catalog.offers AS offer
    WHERE offer.product_id = product.id AND offer.active
      AND EXISTS (
          SELECT FROM catalog.keys AS inventory
          WHERE inventory.offer_id = offer.id AND inventory.status = 'available'
      )
    ORDER BY offer.price_cents, offer.id
    LIMIT 1
) AS cheapest ON true
WHERE product.slug = $1 AND product.active;

-- name: GetActiveProductIDBySlug :one
SELECT id FROM catalog.products WHERE slug = $1 AND active;

-- name: ListProductImages :many
SELECT url, alt
FROM catalog.product_images
WHERE product_id = $1
ORDER BY position;

-- name: ListProductRegions :many
SELECT code, label
FROM catalog.product_regions
WHERE product_id = $1
ORDER BY label, code;

-- name: ListProductGenres :many
SELECT code, label
FROM catalog.product_genres
WHERE product_id = $1
ORDER BY label, code;
