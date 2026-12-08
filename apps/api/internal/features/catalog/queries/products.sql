-- name: GetActiveProductBySlug :one
SELECT id, slug, name, platform, region, image_url
FROM catalog.products
WHERE slug = $1 AND active;
