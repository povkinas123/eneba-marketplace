-- name: FindProfileByAuthUser :one
SELECT id FROM account.profiles
WHERE auth_user_id = sqlc.arg(auth_user_id)::uuid;

-- name: CreateProfileForAuthUser :one
INSERT INTO account.profiles (auth_user_id)
SELECT id FROM auth."user" WHERE id = sqlc.arg(auth_user_id)::uuid
ON CONFLICT (auth_user_id) DO NOTHING
RETURNING id;
