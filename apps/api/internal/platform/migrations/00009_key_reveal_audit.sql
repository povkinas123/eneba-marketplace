-- +goose Up
CREATE TABLE orders.key_reveal_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES account.profiles (id),
    order_id uuid NOT NULL REFERENCES orders.orders (id),
    key_id uuid NOT NULL REFERENCES catalog.keys (id),
    revealed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX key_reveal_audit_profile_idx
    ON orders.key_reveal_audit (profile_id, revealed_at DESC, id);

-- +goose Down
DROP TABLE orders.key_reveal_audit;
