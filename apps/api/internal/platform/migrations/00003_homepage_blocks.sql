-- +goose Up
CREATE TABLE home.home_blocks (
    slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    block_type text NOT NULL UNIQUE CHECK (block_type ~ '^[a-z][a-z0-9_]*$'),
    title text NOT NULL CHECK (btrim(title) <> ''),
    position integer NOT NULL CHECK (position > 0),
    active boolean NOT NULL DEFAULT true,
    UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE
);

INSERT INTO home.home_blocks (slug, block_type, title, position)
VALUES
    ('hero-banner', 'hero_banner', 'Featured offers', 1),
    ('deals', 'deals', 'Deals', 2),
    ('bestsellers', 'bestsellers', 'Bestsellers', 3),
    ('new-releases', 'new_releases', 'New releases', 4),
    ('category-tiles', 'category_tiles', 'Categories', 5);

ALTER TABLE catalog.offers ADD COLUMN msrp_cents bigint CHECK (msrp_cents >= 0);

CREATE TABLE home.new_releases (
    product_id uuid PRIMARY KEY REFERENCES catalog.products (id) ON DELETE CASCADE,
    released_on date NOT NULL
);

CREATE INDEX new_releases_by_date_idx ON home.new_releases (released_on DESC, product_id);

CREATE MATERIALIZED VIEW home.bestseller_sales AS
SELECT offer.product_id, sum(item.quantity) AS units_sold
FROM orders.orders AS sale
JOIN orders.items AS item ON item.order_id = sale.id
JOIN catalog.offers AS offer ON offer.id = item.offer_id
WHERE sale.status IN ('placed', 'fulfilled')
  AND sale.created_at >= now() - interval '30 days'
GROUP BY offer.product_id;

CREATE UNIQUE INDEX bestseller_sales_product_idx ON home.bestseller_sales (product_id);

-- +goose Down
DROP MATERIALIZED VIEW home.bestseller_sales;
DROP TABLE home.new_releases, home.home_blocks;
ALTER TABLE catalog.offers DROP COLUMN msrp_cents;
