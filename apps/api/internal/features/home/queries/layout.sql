-- name: ListEnabledHomeBlocks :many
SELECT slug, block_type, title
FROM home.home_blocks
WHERE active
ORDER BY position;

-- name: GetEnabledHomeBlockByType :one
SELECT slug, block_type, title
FROM home.home_blocks
WHERE active AND block_type = $1;
