//go:build integration

package integration

import (
	"errors"
	"reflect"
	"sync"
	"testing"

	"eneba.local/monorepo/apps/api/internal/features/cart"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCartStore(t *testing.T) {
	ctx := t.Context()
	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	seedCartFixtures(t, pool)

	stocked := cartOfferID(t, pool, "cart-game", "seller-a")
	soldOut := cartOfferID(t, pool, "cart-game", "seller-b")
	inactiveOffer := cartOfferID(t, pool, "cart-game", "seller-c")
	inactiveProduct := cartOfferID(t, pool, "cart-hidden", "seller-a")
	store := cart.NewStore(pool)

	t.Run("prices follow the catalog and count only available keys", func(t *testing.T) {
		lines := []cart.QuoteRequestLine{
			{Selection: cart.Selection{OfferID: soldOut, Quantity: 1}},
			{Selection: cart.Selection{OfferID: stocked, Quantity: 2}, ExpectedUnitPriceCents: new(int64(0))},
			{Selection: cart.Selection{OfferID: inactiveOffer, Quantity: 1}},
			{Selection: cart.Selection{OfferID: inactiveProduct, Quantity: 1}},
			{Selection: cart.Selection{OfferID: uuid.New(), Quantity: 1}},
		}
		quote, err := store.Quote(t.Context(), lines)
		if err != nil {
			t.Fatal(err)
		}
		if len(quote.Lines) != len(lines) || quote.SubtotalCents != 1198 || !quote.HasUnavailableLines {
			t.Fatalf("unexpected quote: %+v", quote)
		}
		if offer := quote.Lines[0]; offer.OfferID != soldOut || offer.Status != cart.OutOfStock || offer.AvailableQuantity != 0 {
			t.Fatalf("wrong sold-out offer: %+v", offer)
		}
		if offer := quote.Lines[1]; offer.OfferID != stocked || offer.Status != cart.Available ||
			offer.AvailableQuantity != 2 || !offer.PriceChanged || offer.Seller.Slug != "seller-a" || offer.Product.Slug != "cart-game" {
			t.Fatalf("wrong exact seller or stock: %+v", offer)
		}
		for i, line := range quote.Lines[2:] {
			if line.OfferID != lines[i+2].OfferID || line.Status != cart.Unavailable || line.UnitPriceCents != nil {
				t.Fatalf("unavailable line supplied a price or changed selection: %+v", line)
			}
		}
		_, err = pool.Exec(t.Context(), "UPDATE catalog.offers SET price_cents = 499 WHERE id = $1", stocked)
		if err != nil {
			t.Fatal(err)
		}
		lines[1].ExpectedUnitPriceCents = new(int64(599))
		lines[1].Quantity = 3
		repriced, err := store.Quote(t.Context(), lines[1:2])
		if err != nil {
			t.Fatal(err)
		}
		got := repriced.Lines[0]
		if got.Status != cart.InsufficientStock || got.Quantity != 3 || got.AvailableQuantity != 2 ||
			got.UnitPriceCents == nil || *got.UnitPriceCents != 499 || !got.PriceChanged ||
			got.LineSubtotalCents != nil || repriced.SubtotalCents != 0 {
			t.Fatalf("wrong repriced and insufficient-stock line: %+v", got)
		}
	})

	t.Run("owns a single active cart and isolates other profiles", func(t *testing.T) {
		buyer, other := cartProfileID(t, pool), cartProfileID(t, pool)
		ctx := t.Context()
		if _, err := pool.Exec(ctx, `
			WITH owned_cart AS (
				INSERT INTO cart.carts(profile_id, status) VALUES ($1, 'abandoned') RETURNING id
			)
			INSERT INTO cart.items(cart_id, offer_id, quantity) SELECT id, $2, 4 FROM owned_cart
		`, buyer, stocked); err != nil {
			t.Fatal(err)
		}
		if selections, err := store.Selections(ctx, buyer); err != nil || len(selections) != 0 {
			t.Fatalf("abandoned cart appeared in active selections: %v, %v", selections, err)
		}
		if _, err := store.AddItem(ctx, buyer, cart.Selection{OfferID: stocked, Quantity: 1}); err != nil {
			t.Fatal(err)
		}
		if _, err := store.AddItem(ctx, buyer, cart.Selection{OfferID: stocked, Quantity: 2}); err != nil {
			t.Fatal(err)
		}
		if items, err := store.Selections(ctx, buyer); err != nil || !reflect.DeepEqual(items, []cart.Selection{{OfferID: stocked, Quantity: 3}}) {
			t.Fatalf("signed-in additive quantity = %v, %v", items, err)
		}
		if items, err := store.RemoveItem(ctx, other, stocked); err != nil || len(items) != 0 {
			t.Fatalf("other profile removed an unowned selection: %v, %v", items, err)
		}
		item := cart.Selection{OfferID: stocked, Quantity: 99}
		for range 2 {
			if items, err := store.UpdateItem(ctx, buyer, item); err != nil || !reflect.DeepEqual(items, []cart.Selection{item}) {
				t.Fatalf("absolute quantity = %v, %v", items, err)
			}
		}
		if _, err := store.AddItem(ctx, buyer, cart.Selection{OfferID: stocked, Quantity: 1}); !errors.Is(err, cart.ErrCartLimit) {
			t.Fatalf("over-quantity error = %v", err)
		}
		items, err := store.Selections(ctx, buyer)
		if err != nil || !reflect.DeepEqual(items, []cart.Selection{item}) {
			t.Fatalf("cart changed after rejected mutation: %v, %v", items, err)
		}
		for range 2 {
			if items, err := store.RemoveItem(ctx, buyer, stocked); err != nil || len(items) != 0 {
				t.Fatalf("idempotent removal result = %v, %v", items, err)
			}
		}
	})

	t.Run("concurrent first adds preserve quantity", func(t *testing.T) {
		profile := cartProfileID(t, pool)
		ctx := t.Context()
		const adds = 8
		start := make(chan struct{})
		results := make(chan error, adds)
		var work sync.WaitGroup
		for range adds {
			work.Go(func() {
				<-start
				_, err := store.AddItem(ctx, profile, cart.Selection{OfferID: stocked, Quantity: 1})
				results <- err
			})
		}
		close(start)
		work.Wait()
		close(results)
		for err := range results {
			if err != nil {
				t.Fatal(err)
			}
		}
		items, err := store.Selections(ctx, profile)
		if err != nil || !reflect.DeepEqual(items, []cart.Selection{{OfferID: stocked, Quantity: adds}}) {
			t.Fatalf("concurrent cart quantity = %v, %v", items, err)
		}
	})
}

func cartProfileID(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(t.Context(), "INSERT INTO account.profiles DEFAULT VALUES RETURNING id").Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func cartOfferID(t *testing.T, pool *pgxpool.Pool, productSlug, sellerSlug string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(t.Context(), `
		SELECT offer.id FROM catalog.offers AS offer
		JOIN catalog.products AS product ON product.id = offer.product_id
		JOIN catalog.sellers AS seller ON seller.id = offer.seller_id
		WHERE product.slug = $1 AND seller.slug = $2
	`, productSlug, sellerSlug).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func seedCartFixtures(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	if _, err := pool.Exec(t.Context(), `
		INSERT INTO catalog.products (slug, name, platform, region, active) VALUES
			('cart-game', 'The Game', 'Steam', 'Europe', true),
			('cart-hidden', 'Hidden Game', 'Steam', 'Global', false);
		INSERT INTO catalog.sellers (slug, name) VALUES
			('seller-a', 'Seller A'), ('seller-b', 'Seller B'), ('seller-c', 'Seller C');
		INSERT INTO catalog.offers (product_id, seller_id, price_cents, active)
		SELECT product.id, seller.id, fixture.price, fixture.active
		FROM (VALUES ('cart-game', 'seller-a', 599, true), ('cart-game', 'seller-b', 699, true),
		             ('cart-game', 'seller-c', 499, false), ('cart-hidden', 'seller-a', 599, true))
		     AS fixture(product_slug, seller_slug, price, active)
		JOIN catalog.products AS product ON product.slug = fixture.product_slug
		JOIN catalog.sellers AS seller ON seller.slug = fixture.seller_slug;
	`); err != nil {
		t.Fatal(err)
	}
	offer := cartOfferID(t, pool, "cart-game", "seller-a")
	// Available, reserved, and sold keys share a single offer.
	if _, err := pool.Exec(t.Context(), `
		WITH buyer AS (
			INSERT INTO account.profiles DEFAULT VALUES RETURNING id
		), owned_cart AS (
			INSERT INTO cart.carts (profile_id) SELECT id FROM buyer RETURNING id, profile_id
		), attempt AS (
			INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key, status)
			SELECT id, profile_id, 'cart-test', 'completed' FROM owned_cart RETURNING id
		), sale AS (
			INSERT INTO orders.orders (checkout_attempt_id, total_cents)
			SELECT id, 599 FROM attempt RETURNING id
		), sold_item AS (
			INSERT INTO orders.items (order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
			SELECT id, $1, 'The Game', 'Seller A', 1, 599 FROM sale RETURNING id
		), reservation AS (
			INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key)
			SELECT id, profile_id, 'cart-test-pending' FROM owned_cart RETURNING id
		)
		INSERT INTO catalog.keys (offer_id, ciphertext, status, reserved_by_checkout_id, reserved_until, order_item_id)
		SELECT $1::uuid, decode('01', 'hex'), 'available', NULL::uuid, NULL::timestamptz, NULL::uuid
		FROM generate_series(1, 2)
		UNION ALL SELECT $1, decode('02', 'hex'), 'sold', NULL, NULL, id FROM sold_item
		UNION ALL SELECT $1, decode('03', 'hex'), 'reserved', id, now() + interval '10 minutes', NULL FROM reservation
	`, offer); err != nil {
		t.Fatal(err)
	}
}
