-- name: ListActiveBanners :many
SELECT slug, title, image_url, href
FROM home.banners
WHERE active
ORDER BY position;
