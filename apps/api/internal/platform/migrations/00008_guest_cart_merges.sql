-- +goose Up
CREATE TABLE cart.guest_merges (
    profile_id uuid NOT NULL REFERENCES account.profiles (id) ON DELETE CASCADE,
    guest_cart_id uuid NOT NULL,
    selection_fingerprint bytea NOT NULL CHECK (octet_length(selection_fingerprint) = 32),
    merged_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, guest_cart_id)
);

-- +goose Down
DROP TABLE cart.guest_merges;
