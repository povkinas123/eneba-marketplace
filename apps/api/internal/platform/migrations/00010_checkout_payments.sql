-- +goose Up
ALTER TABLE checkout.attempts
    ADD COLUMN payment_provider text CHECK (payment_provider IN ('fake', 'stripe')),
    ADD COLUMN payment_intent_id text,
    ADD COLUMN request_fingerprint bytea CHECK (octet_length(request_fingerprint) = 32),
    ADD COLUMN reservation_expires_at timestamptz,
    ADD COLUMN payment_declined boolean NOT NULL DEFAULT false,
    ADD COLUMN cancellation_requested boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT attempts_payment_fields CHECK (
        (payment_provider IS NULL AND payment_intent_id IS NULL AND request_fingerprint IS NULL AND reservation_expires_at IS NULL)
        OR (payment_provider IS NOT NULL AND request_fingerprint IS NOT NULL AND reservation_expires_at IS NOT NULL)
    );

CREATE UNIQUE INDEX attempts_payment_idempotency_idx ON checkout.attempts (profile_id, idempotency_key)
    WHERE payment_provider IS NOT NULL;
CREATE UNIQUE INDEX attempts_intent_idx ON checkout.attempts (payment_provider, payment_intent_id)
    WHERE payment_intent_id IS NOT NULL;
CREATE INDEX attempts_pending_expiry_idx ON checkout.attempts (reservation_expires_at, id)
    WHERE status = 'pending' AND payment_provider IS NOT NULL;

CREATE TABLE checkout.stripe_events (
    provider text NOT NULL CHECK (provider IN ('fake', 'stripe')),
    event_id text NOT NULL,
    event_type text NOT NULL,
    payment_intent_id text NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, event_id)
);

CREATE TABLE checkout.fake_intents (
    intent_id text PRIMARY KEY,
    attempt_id uuid NOT NULL UNIQUE REFERENCES checkout.attempts (id) ON DELETE CASCADE,
    idempotency_key text NOT NULL UNIQUE,
    amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 50 AND 99999999),
    currency text NOT NULL CHECK (currency = 'eur'),
    status text NOT NULL CHECK (status IN ('requires_payment_method', 'succeeded', 'canceled')),
    generation integer NOT NULL DEFAULT 0 CHECK (generation >= 0)
);

CREATE TABLE checkout.delivery_outbox (
    order_id uuid PRIMARY KEY REFERENCES orders.orders (id),
    recipient text NOT NULL,
    available_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz
);

CREATE INDEX delivery_outbox_available_idx ON checkout.delivery_outbox (available_at, order_id)
    WHERE sent_at IS NULL;

DROP MATERIALIZED VIEW home.bestseller_sales;
CREATE MATERIALIZED VIEW home.bestseller_sales AS
SELECT offer.product_id, sum(item.quantity) AS units_sold
FROM orders.orders AS sale
JOIN checkout.attempts AS attempt ON attempt.id = sale.checkout_attempt_id
JOIN orders.items AS item ON item.order_id = sale.id
JOIN catalog.offers AS offer ON offer.id = item.offer_id
WHERE attempt.status = 'completed' AND sale.status IN ('placed', 'fulfilled')
  AND sale.created_at >= now() - interval '30 days'
GROUP BY offer.product_id;

CREATE UNIQUE INDEX bestseller_sales_product_idx ON home.bestseller_sales (product_id);

-- +goose Down
DROP MATERIALIZED VIEW home.bestseller_sales;
CREATE MATERIALIZED VIEW home.bestseller_sales AS
SELECT offer.product_id, sum(item.quantity) AS units_sold
FROM orders.orders AS sale
JOIN orders.items AS item ON item.order_id = sale.id
JOIN catalog.offers AS offer ON offer.id = item.offer_id
WHERE sale.status IN ('placed', 'fulfilled')
  AND sale.created_at >= now() - interval '30 days'
GROUP BY offer.product_id;

CREATE UNIQUE INDEX bestseller_sales_product_idx ON home.bestseller_sales (product_id);
DROP TABLE checkout.delivery_outbox, checkout.stripe_events, checkout.fake_intents;
DROP INDEX checkout.attempts_pending_expiry_idx, checkout.attempts_intent_idx, checkout.attempts_payment_idempotency_idx;
ALTER TABLE checkout.attempts
    DROP CONSTRAINT attempts_payment_fields,
    DROP COLUMN cancellation_requested,
    DROP COLUMN payment_declined,
    DROP COLUMN reservation_expires_at,
    DROP COLUMN request_fingerprint,
    DROP COLUMN payment_intent_id,
    DROP COLUMN payment_provider;
