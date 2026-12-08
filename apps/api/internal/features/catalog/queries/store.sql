-- name: ListStoreProducts :many
WITH input AS (
    SELECT catalog.normalize_search_text(sqlc.narg(search_term)::text) AS term
)
SELECT product.slug, product.name, product.platform, product.region,
       product.image_url, product.kind, coalesce(cheapest.price_cents, -1)::bigint AS price_cents
FROM catalog.products AS product
CROSS JOIN input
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
WHERE product.active
  AND (input.term IS NULL OR (char_length(input.term) >= 2 AND (
      product.search_text ILIKE input.term || '%'
      OR (char_length(input.term) >= 3 AND product.search_text OPERATOR(public.%>) input.term)
  )))
  AND (sqlc.narg(platform)::text[] IS NULL OR product.platform = ANY(sqlc.narg(platform)::text[]))
  AND (sqlc.narg(kind)::text[] IS NULL OR product.kind = ANY(sqlc.narg(kind)::text[]))
  AND (sqlc.narg(region)::text[] IS NULL OR EXISTS (
      SELECT FROM catalog.product_regions AS region
      WHERE region.product_id = product.id AND region.code = ANY(sqlc.narg(region)::text[])
  ))
  AND (sqlc.narg(genre)::text[] IS NULL OR EXISTS (
      SELECT FROM catalog.product_genres AS genre
      WHERE genre.product_id = product.id AND genre.code = ANY(sqlc.narg(genre)::text[])
  ))
  AND (sqlc.narg(min_price_cents)::bigint IS NULL OR cheapest.price_cents >= sqlc.narg(min_price_cents))
  AND (sqlc.narg(max_price_cents)::bigint IS NULL OR cheapest.price_cents <= sqlc.narg(max_price_cents))
ORDER BY
    CASE WHEN sqlc.arg(sort)::text = 'relevance' THEN catalog.product_search_rank(product.search_text, input.term) END DESC,
    CASE WHEN sqlc.arg(sort)::text = 'name_asc' THEN lower(product.name) END,
    CASE WHEN sqlc.arg(sort)::text = 'price_asc' THEN cheapest.price_cents END ASC NULLS LAST,
    CASE WHEN sqlc.arg(sort)::text = 'price_desc' THEN cheapest.price_cents END DESC NULLS LAST,
    CASE WHEN sqlc.arg(sort)::text = 'newest' THEN product.created_at END DESC,
    product.slug
LIMIT sqlc.arg(page_size)::integer OFFSET sqlc.arg(page_offset)::bigint;

-- name: ListStoreFacets :many
WITH input AS (
    SELECT catalog.normalize_search_text(sqlc.narg(search_term)::text) AS term
), matched AS MATERIALIZED (
    SELECT product.id, product.platform, product.kind, cheapest.price_cents,
           (sqlc.narg(platform)::text[] IS NULL OR product.platform = ANY(sqlc.narg(platform)::text[])) AS matches_platform,
           (sqlc.narg(kind)::text[] IS NULL OR product.kind = ANY(sqlc.narg(kind)::text[])) AS matches_kind,
           (sqlc.narg(region)::text[] IS NULL OR EXISTS (
               SELECT FROM catalog.product_regions AS region
               WHERE region.product_id = product.id AND region.code = ANY(sqlc.narg(region)::text[])
           )) AS matches_region,
           (sqlc.narg(genre)::text[] IS NULL OR EXISTS (
               SELECT FROM catalog.product_genres AS genre
               WHERE genre.product_id = product.id AND genre.code = ANY(sqlc.narg(genre)::text[])
           )) AS matches_genre,
           ((sqlc.narg(min_price_cents)::bigint IS NULL OR cheapest.price_cents >= sqlc.narg(min_price_cents))
             AND (sqlc.narg(max_price_cents)::bigint IS NULL OR cheapest.price_cents <= sqlc.narg(max_price_cents))) AS matches_price
    FROM catalog.products AS product
    CROSS JOIN input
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
    WHERE product.active
      AND (input.term IS NULL OR (char_length(input.term) >= 2 AND (
          product.search_text ILIKE input.term || '%'
          OR (char_length(input.term) >= 3 AND product.search_text OPERATOR(public.%>) input.term)
      )))
), options AS (
    SELECT 'platform'::text AS dimension, platform AS value, platform AS label, count(*)::bigint AS count
    FROM matched
    WHERE matches_kind AND matches_region AND matches_genre AND matches_price
    GROUP BY platform
    UNION ALL
    SELECT 'region', region.code, min(region.label), count(*)
    FROM matched
    JOIN catalog.product_regions AS region ON region.product_id = matched.id
    WHERE matches_platform AND matches_kind AND matches_genre AND matches_price
    GROUP BY region.code
    UNION ALL
    SELECT 'genre', genre.code, min(genre.label), count(*)
    FROM matched
    JOIN catalog.product_genres AS genre ON genre.product_id = matched.id
    WHERE matches_platform AND matches_kind AND matches_region AND matches_price
    GROUP BY genre.code
    UNION ALL
    SELECT 'type', kind, CASE kind WHEN 'game' THEN 'Game' ELSE 'Gift card' END, count(*)
    FROM matched
    WHERE kind IS NOT NULL AND matches_platform AND matches_region AND matches_genre AND matches_price
    GROUP BY kind
)
SELECT 'summary'::text AS dimension, ''::text AS value, ''::text AS label,
       count(*) FILTER (WHERE matches_price)::bigint AS count,
       coalesce(min(price_cents), -1)::bigint AS min_price_cents,
       coalesce(max(price_cents), -1)::bigint AS max_price_cents
FROM matched
WHERE matches_platform AND matches_kind AND matches_region AND matches_genre
UNION ALL
SELECT dimension, value, label, count, -1, -1
FROM options
ORDER BY dimension, label, value;
