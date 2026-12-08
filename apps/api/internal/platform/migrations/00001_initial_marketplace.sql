-- +goose Up
CREATE SCHEMA account;
CREATE SCHEMA catalog;
CREATE SCHEMA cart;
CREATE SCHEMA checkout;
CREATE SCHEMA orders;
CREATE SCHEMA home;

CREATE TABLE account.profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name text CHECK (btrim(display_name) <> ''),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE catalog.products (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    name text NOT NULL CHECK (btrim(name) <> ''),
    platform text NOT NULL CHECK (btrim(platform) <> ''),
    region text NOT NULL CHECK (btrim(region) <> ''),
    image_url text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX products_active_name_trgm_idx ON catalog.products
    USING gin (name public.gin_trgm_ops) WHERE active;

CREATE TABLE catalog.sellers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE TABLE catalog.offers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id uuid NOT NULL REFERENCES catalog.products (id),
    seller_id uuid NOT NULL REFERENCES catalog.sellers (id),
    price_cents bigint NOT NULL CHECK (price_cents >= 0),
    active boolean NOT NULL DEFAULT true,
    UNIQUE (product_id, seller_id)
);

CREATE INDEX offers_seller_idx ON catalog.offers (seller_id);
CREATE INDEX offers_active_product_price_idx ON catalog.offers (product_id, price_cents, id) WHERE active;

CREATE TABLE cart.carts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid REFERENCES account.profiles (id),
    guest_token_hash bytea UNIQUE CHECK (octet_length(guest_token_hash) = 32),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'checked_out', 'abandoned')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT carts_one_owner CHECK ((profile_id IS NULL) <> (guest_token_hash IS NULL)),
    UNIQUE (id, profile_id)
);

CREATE INDEX carts_profile_idx ON cart.carts (profile_id) WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX carts_one_active_per_profile_idx ON cart.carts (profile_id)
    WHERE status = 'active' AND profile_id IS NOT NULL;

CREATE TABLE cart.items (
    cart_id uuid NOT NULL REFERENCES cart.carts (id) ON DELETE CASCADE,
    offer_id uuid NOT NULL REFERENCES catalog.offers (id),
    quantity integer NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (cart_id, offer_id)
);

CREATE INDEX cart_items_offer_idx ON cart.items (offer_id);

CREATE TABLE checkout.attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id uuid NOT NULL,
    profile_id uuid NOT NULL,
    idempotency_key text NOT NULL CHECK (btrim(idempotency_key) <> ''),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (cart_id, profile_id) REFERENCES cart.carts (id, profile_id),
    UNIQUE (cart_id, idempotency_key)
);

CREATE UNIQUE INDEX attempts_one_pending_per_cart_idx ON checkout.attempts (cart_id) WHERE status = 'pending';
CREATE INDEX attempts_profile_history_idx ON checkout.attempts (profile_id, created_at DESC, id);

CREATE TABLE orders.orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    checkout_attempt_id uuid NOT NULL UNIQUE REFERENCES checkout.attempts (id),
    status text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'fulfilled', 'cancelled')),
    total_cents bigint NOT NULL CHECK (total_cents >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders.items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders.orders (id),
    offer_id uuid NOT NULL REFERENCES catalog.offers (id),
    product_name text NOT NULL CHECK (btrim(product_name) <> ''),
    seller_name text NOT NULL CHECK (btrim(seller_name) <> ''),
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price_cents bigint NOT NULL CHECK (unit_price_cents >= 0),
    UNIQUE (order_id, offer_id),
    UNIQUE (id, offer_id)
);

CREATE INDEX order_items_offer_idx ON orders.items (offer_id);

CREATE TABLE catalog.keys (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id uuid NOT NULL REFERENCES catalog.offers (id),
    ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) > 0),
    status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'sold')),
    reserved_by_checkout_id uuid REFERENCES checkout.attempts (id),
    reserved_until timestamptz,
    order_item_id uuid,
    FOREIGN KEY (order_item_id, offer_id) REFERENCES orders.items (id, offer_id),
    CONSTRAINT keys_status_fields CHECK (
        (status = 'available' AND reserved_by_checkout_id IS NULL AND reserved_until IS NULL AND order_item_id IS NULL)
        OR (status = 'reserved' AND reserved_by_checkout_id IS NOT NULL AND reserved_until IS NOT NULL AND order_item_id IS NULL)
        OR (status = 'sold' AND reserved_by_checkout_id IS NULL AND reserved_until IS NULL AND order_item_id IS NOT NULL)
    )
);

CREATE INDEX keys_offer_idx ON catalog.keys (offer_id);
CREATE INDEX keys_checkout_idx ON catalog.keys (reserved_by_checkout_id) WHERE reserved_by_checkout_id IS NOT NULL;
CREATE INDEX keys_order_item_idx ON catalog.keys (order_item_id) WHERE order_item_id IS NOT NULL;
CREATE INDEX keys_available_idx ON catalog.keys (offer_id, id) WHERE status = 'available';
CREATE INDEX keys_reserved_expiry_idx ON catalog.keys (reserved_until, id) WHERE status = 'reserved';

CREATE TABLE home.sections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title text NOT NULL CHECK (btrim(title) <> ''),
    position integer NOT NULL CHECK (position > 0),
    active boolean NOT NULL DEFAULT true,
    UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE
);

CREATE TABLE home.section_products (
    section_id uuid NOT NULL REFERENCES home.sections (id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position > 0),
    PRIMARY KEY (section_id, product_id),
    UNIQUE (section_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

CREATE INDEX section_products_product_idx ON home.section_products (product_id);

-- +goose Down
DROP TABLE home.section_products, home.sections;
DROP TABLE catalog.keys;
DROP TABLE orders.items, orders.orders;
DROP TABLE checkout.attempts;
DROP TABLE cart.items, cart.carts;
DROP TABLE catalog.offers, catalog.sellers, catalog.products;
DROP TABLE account.profiles;
DROP SCHEMA home, orders, checkout, cart, catalog, account;
