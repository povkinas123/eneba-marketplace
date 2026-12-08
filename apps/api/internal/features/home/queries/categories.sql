-- name: ListActiveCategories :many
SELECT slug, title
FROM home.sections
WHERE active
ORDER BY position;
