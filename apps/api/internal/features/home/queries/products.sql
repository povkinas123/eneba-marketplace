-- name: ListDeals :many
SELECT product.slug, product.name, product.platform, product.region, product.image_url,
       cheapest.price_cents, cheapest.msrp_cents
FROM catalog.products AS product
JOIN LATERAL (
    SELECT offer.price_cents, offer.msrp_cents
    FROM catalog.offers AS offer
    WHERE offer.product_id = product.id AND offer.active
      AND offer.msrp_cents > offer.price_cents
      AND EXISTS (
          SELECT FROM catalog.keys AS inventory
          WHERE inventory.offer_id = offer.id AND inventory.status = 'available'
      )
    ORDER BY offer.price_cents, offer.msrp_cents DESC NULLS LAST, offer.id
    LIMIT 1
) AS cheapest ON true
WHERE product.active
ORDER BY (cheapest.msrp_cents - cheapest.price_cents)::numeric / cheapest.msrp_cents DESC,
         product.slug
LIMIT 8;

-- name: ListBestsellers :many
SELECT product.slug, product.name, product.platform, product.region, product.image_url,
       cheapest.price_cents
FROM home.bestseller_sales AS sales
JOIN catalog.products AS product ON product.id = sales.product_id
JOIN LATERAL (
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
WHERE product.active
ORDER BY sales.units_sold DESC, product.slug
LIMIT 8;

-- name: ListNewReleases :many
SELECT product.slug, product.name, product.platform, product.region, product.image_url,
       cheapest.price_cents, release_date.released_on
FROM home.new_releases AS release_date
JOIN catalog.products AS product ON product.id = release_date.product_id
JOIN LATERAL (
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
WHERE product.active AND release_date.released_on <= current_date
ORDER BY release_date.released_on DESC, product.slug
LIMIT 8;
