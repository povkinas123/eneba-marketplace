-- +goose Up
ALTER TABLE catalog.products
    ADD COLUMN description text CHECK (btrim(description) <> ''),
    ADD COLUMN activation_steps text[] NOT NULL DEFAULT '{}' CHECK (array_position(activation_steps, NULL) IS NULL);

CREATE TABLE catalog.product_images (
    product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position > 0),
    url text NOT NULL CHECK (btrim(url) <> ''),
    alt text NOT NULL,
    PRIMARY KEY (product_id, position),
    UNIQUE (product_id, url)
);

ALTER TABLE catalog.sellers
    ADD COLUMN rating_hundredths smallint CHECK (rating_hundredths BETWEEN 0 AND 500);

-- +goose Down
ALTER TABLE catalog.sellers DROP COLUMN rating_hundredths;
DROP TABLE catalog.product_images;
ALTER TABLE catalog.products DROP COLUMN activation_steps, DROP COLUMN description;
