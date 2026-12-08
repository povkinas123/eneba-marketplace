-- name: SuggestProducts :many
WITH input AS (
    SELECT catalog.normalize_search_text(sqlc.arg(query)::text) AS term
)
SELECT product.slug, product.name, product.platform, product.region
FROM catalog.products AS product
CROSS JOIN input
WHERE product.active AND char_length(input.term) >= 2
  AND (product.search_text ILIKE input.term || '%'
       OR (char_length(input.term) >= 3 AND product.search_text OPERATOR(public.%>) input.term))
ORDER BY catalog.product_search_rank(product.search_text, input.term) DESC, product.slug
LIMIT sqlc.arg(maximum)::integer;

-- name: SearchCorrection :one
WITH input AS (
    SELECT catalog.normalize_search_text(sqlc.arg(query)::text) AS term
), best AS (
    SELECT product.name, public.word_similarity(input.term, product.search_text) AS similarity,
           bool_or(
               product.search_text ILIKE input.term || '%'
               OR to_tsvector('simple', product.search_text) @@ plainto_tsquery('simple', input.term)
           ) OVER () AS has_literal_match
    FROM catalog.products AS product
    CROSS JOIN input
    WHERE product.active AND char_length(input.term) >= 3
      AND (product.search_text ILIKE input.term || '%' OR product.search_text OPERATOR(public.%>) input.term)
    ORDER BY catalog.product_search_rank(product.search_text, input.term) DESC, product.slug
    LIMIT 1
)
SELECT name
FROM best
WHERE similarity >= 0.60 AND NOT has_literal_match;
