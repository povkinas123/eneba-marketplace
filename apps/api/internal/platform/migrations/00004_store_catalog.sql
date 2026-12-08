-- +goose Up
ALTER TABLE catalog.products ADD COLUMN kind text CHECK (kind IN ('game', 'gift_card'));

CREATE TABLE catalog.product_regions (
    product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    code text NOT NULL CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    label text NOT NULL CHECK (btrim(label) <> ''),
    PRIMARY KEY (product_id, code)
);

CREATE TABLE catalog.product_genres (
    product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    code text NOT NULL CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    label text NOT NULL CHECK (btrim(label) <> ''),
    PRIMARY KEY (product_id, code)
);

CREATE INDEX product_regions_code_product_idx ON catalog.product_regions (code, product_id);
CREATE INDEX product_genres_code_product_idx ON catalog.product_genres (code, product_id);
CREATE INDEX products_active_platform_kind_idx ON catalog.products (platform, kind) WHERE active;
CREATE INDEX products_active_name_order_idx ON catalog.products (lower(name), slug) WHERE active;
CREATE INDEX products_active_newest_idx ON catalog.products (created_at DESC, slug) WHERE active;

-- +goose Down
DROP INDEX catalog.products_active_newest_idx, catalog.products_active_name_order_idx,
    catalog.products_active_platform_kind_idx;
DROP TABLE catalog.product_genres, catalog.product_regions;
ALTER TABLE catalog.products DROP COLUMN kind;
