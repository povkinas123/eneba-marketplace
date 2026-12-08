//go:build integration

package integration

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/seed"
	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSeedIdempotency(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatalf("open seed test pool: %v", err)
	}
	t.Cleanup(pool.Close)

	cipher := catalogSeedCipher(t)
	data := seedFixture()
	applySeed(t, ctx, pool, data)
	assertSeedCounts(t, ctx, pool)
	assertPrices(t, ctx, pool, []int64{800, 900, 1000, 1200})
	assertSeededProductDetails(t, ctx, pool)
	if _, err := pool.Exec(ctx, "UPDATE home.home_blocks SET active = false WHERE slug = 'deals'"); err != nil {
		t.Fatalf("disable deals before reseeding: %v", err)
	}

	// Keep an active reservation in the seed's own inventory across subsequent runs.
	if _, err := pool.Exec(ctx, `
		WITH buyer AS (
			INSERT INTO account.profiles (display_name) VALUES ('Seed Test Buyer') RETURNING id
		), cart AS (
			INSERT INTO cart.carts (profile_id) SELECT id FROM buyer RETURNING id, profile_id
		), attempt AS (
			INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key)
			SELECT id, profile_id, 'seed-test' FROM cart RETURNING id
		)
		UPDATE catalog.keys
		SET status = 'reserved', reserved_by_checkout_id = (SELECT id FROM attempt),
			reserved_until = TIMESTAMPTZ '2100-01-01 00:00:00+00'
		WHERE id = (SELECT id FROM catalog.keys ORDER BY id LIMIT 1)
	`); err != nil {
		t.Fatalf("reserve synthetic key: %v", err)
	}

	before := seededRows(t, ctx, pool)
	applySeed(t, ctx, pool, data)
	if after := seededRows(t, ctx, pool); !reflect.DeepEqual(after, before) {
		t.Fatal("second seed changed persisted rows or inventory reservations")
	}

	assertLegacyInventoryUpgrade(t, ctx, pool, data, cipher)

	idsBefore := seedEntityIDs(t, ctx, pool)
	*data.Offers[0].PromotionalPriceCents = 700
	data.HomeBlocks[0].ProductSlugs = []string{"demo-card"}
	slices.Reverse(data.HomeBlocks)
	slices.Reverse(data.Banners)
	applySeed(t, ctx, pool, data)
	if idsAfter := seedEntityIDs(t, ctx, pool); !reflect.DeepEqual(idsAfter, idsBefore) {
		t.Fatal("snapshot refresh replaced existing entity IDs")
	}
	assertPrices(t, ctx, pool, []int64{700, 800, 900, 1200})
	var members []string
	if err := pool.QueryRow(ctx, `
		SELECT array_agg(product.slug ORDER BY placement.position)
		FROM home.section_products AS placement
		JOIN home.sections AS section ON section.id = placement.section_id
		JOIN catalog.products AS product ON product.id = placement.product_id
		WHERE section.slug = 'demo-featured' AND section.position = 2
	`).Scan(&members); err != nil || !slices.Equal(members, []string{"demo-card"}) {
		t.Fatalf("refreshed featured placement = (%v, %v), want [demo-card]", members, err)
	}
	var firstBanner string
	if err := pool.QueryRow(ctx, "SELECT slug FROM home.banners WHERE position = 1").Scan(&firstBanner); err != nil || firstBanner != "demo-gifts" {
		t.Fatalf("first banner after refresh = (%q, %v), want demo-gifts", firstBanner, err)
	}

	if _, err := pool.Exec(ctx, `
		INSERT INTO home.banners (slug, title, image_url, href, position)
		VALUES ('manual-banner', 'Manual Banner', '/manual.png', '/', 3)
	`); err != nil {
		t.Fatalf("insert independent banner: %v", err)
	}
	before = seededRows(t, ctx, pool)
	data.Products[0].Name = "Should Roll Back"
	data.Banners = append(data.Banners, snapshot.Banner{
		Slug: "demo-new", Title: "Would Conflict", ImageURL: "/new.png", Href: "/",
	})
	if err := seed.Apply(ctx, pool, data, cipher); err == nil {
		t.Fatal("seed succeeded despite a conflicting banner position")
	}
	if after := seededRows(t, ctx, pool); !reflect.DeepEqual(after, before) {
		t.Fatal("failed seed changed persisted rows")
	}

	t.Run("compare offers", func(t *testing.T) {
		assertSeededOfferComparison(t, ctx, pool)
	})
}

func TestProductionSeedRequiresEmptyCatalog(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)

	data := seedFixture()
	cipher := catalogSeedCipher(t)
	otherSource := data
	otherSource.Source = snapshot.Eneba
	if err := seed.ApplyProduction(ctx, pool, otherSource, cipher); err == nil {
		t.Fatal("production seed accepted a non-synthetic snapshot")
	}

	results := make(chan error, 2)
	for range 2 {
		go func() { results <- seed.ApplyProduction(ctx, pool, data, cipher) }()
	}
	applied := 0
	for range 2 {
		switch err := <-results; {
		case err == nil:
			applied++
		case errors.Is(err, seed.ErrCatalogNotEmpty):
		default:
			t.Fatalf("unexpected production seed error: %v", err)
		}
	}
	if applied != 1 {
		t.Fatalf("%d production seeds succeeded, want one", applied)
	}
	assertSeedCounts(t, ctx, pool)

	var keyID uuid.UUID
	var sealed []byte
	if err := pool.QueryRow(ctx, "SELECT id, ciphertext FROM catalog.keys ORDER BY id LIMIT 1").Scan(&keyID, &sealed); err != nil {
		t.Fatal(err)
	}
	if code, err := cipher.Open(keyID, sealed); err != nil || !strings.HasPrefix(code, "DEMO-CHECKOUT-") {
		t.Fatal("production seed did not encrypt synthetic inventory with the configured key")
	}

	before := seededRows(t, ctx, pool)
	data.Products[0].Name = "Attempted replacement"
	if err := seed.ApplyProduction(ctx, pool, data, cipher); !errors.Is(err, seed.ErrCatalogNotEmpty) {
		t.Fatalf("production seed on a populated catalog = %v, want refusal", err)
	}
	if after := seededRows(t, ctx, pool); !reflect.DeepEqual(after, before) {
		t.Fatal("refused production seed changed persisted rows")
	}
}

func assertLegacyInventoryUpgrade(t *testing.T, ctx context.Context, pool *pgxpool.Pool, data snapshot.Snapshot, cipher *keycipher.Cipher) {
	t.Helper()

	// The first row is reserved by TestSeedIdempotency. Set up both legacy cases.
	ids := seedEntityIDs(t, ctx, pool)["catalog.keys"][:2]
	for _, id := range ids {
		marker := sha256.Sum256([]byte("eneba.local/dev-seed/inventory/" + id.String()))
		if _, err := pool.Exec(ctx, "UPDATE catalog.keys SET ciphertext = $2 WHERE id = $1", id, marker[:]); err != nil {
			t.Fatalf("restore synthetic legacy marker: %v", err)
		}
	}
	applySeed(t, ctx, pool, data)

	var reserved, available []byte
	if err := pool.QueryRow(ctx, "SELECT ciphertext FROM catalog.keys WHERE id = $1 AND status = 'reserved'", ids[0]).Scan(&reserved); err != nil {
		t.Fatal(err)
	}
	marker := sha256.Sum256([]byte("eneba.local/dev-seed/inventory/" + ids[0].String()))
	if !bytes.Equal(reserved, marker[:]) {
		t.Fatal("seed replaced reserved inventory")
	}
	if err := pool.QueryRow(ctx, "SELECT ciphertext FROM catalog.keys WHERE id = $1 AND status = 'available'", ids[1]).Scan(&available); err != nil {
		t.Fatal(err)
	}
	if code, err := cipher.Open(ids[1], available); err != nil || !strings.HasPrefix(code, "DEMO-CHECKOUT-") {
		t.Fatal("seed did not upgrade available legacy inventory")
	}
}

func assertSeededProductDetails(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	store := catalog.NewStore(pool)
	product, err := store.GetActiveProductBySlug(ctx, "demo-game")
	if err != nil {
		t.Fatal(err)
	}
	if product.Description == nil || *product.Description != "Demo description" ||
		!slices.Equal(product.Gallery, []catalog.ProductImage{
			{URL: "/z-cover.webp", Alt: "Cover artwork"}, {URL: "/a-screenshot.webp", Alt: "A screenshot"},
		}) ||
		!slices.Equal(product.ActivationSteps, []string{"Redeem your key"}) ||
		!slices.Equal(product.Regions, []catalog.ProductTag{{Code: "global", Label: "Global"}}) ||
		!slices.Equal(product.Genres, []catalog.ProductTag{{Code: "action", Label: "Action"}}) {
		t.Fatalf("seeded product details = %+v", product)
	}
}

func assertSeededOfferComparison(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	if _, err := pool.Exec(ctx, `
		UPDATE catalog.keys SET status = 'available', reserved_by_checkout_id = NULL, reserved_until = NULL
		WHERE reserved_by_checkout_id = (SELECT id FROM checkout.attempts WHERE idempotency_key = 'seed-test');

		WITH buyer AS (
			INSERT INTO account.profiles (display_name) VALUES ('Comparison Test Buyer') RETURNING id
		), customer_cart AS (
			INSERT INTO cart.carts (profile_id, status)
			SELECT id, 'checked_out' FROM buyer
			RETURNING id, profile_id
		), attempts AS (
			INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key, status)
			SELECT customer_cart.id, customer_cart.profile_id, sale_state, 'completed'
			FROM customer_cart CROSS JOIN (VALUES ('placed'), ('fulfilled'), ('cancelled')) AS fixture(sale_state)
			RETURNING id, idempotency_key
		), sales AS (
			INSERT INTO orders.orders (checkout_attempt_id, status, total_cents)
			SELECT attempts.id, attempts.idempotency_key, fixture.quantity * offer.price_cents
			FROM attempts
			JOIN (VALUES ('placed', 'demo-game', 2), ('fulfilled', 'demo-card', 3), ('cancelled', 'demo-game', 7))
			AS fixture(sale_state, product_slug, quantity) ON fixture.sale_state = attempts.idempotency_key
			JOIN catalog.products AS product ON product.slug = fixture.product_slug
			JOIN catalog.offers AS offer ON offer.product_id = product.id
			JOIN catalog.sellers AS seller ON seller.id = offer.seller_id AND seller.slug = 'demo-extra-a'
			RETURNING id, status
		)
		INSERT INTO orders.items (order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
		SELECT sales.id, offer.id, product.name, seller.name, fixture.quantity, offer.price_cents
		FROM sales
		JOIN (VALUES ('placed', 'demo-game', 2), ('fulfilled', 'demo-card', 3), ('cancelled', 'demo-game', 7))
		AS fixture(sale_state, product_slug, quantity) ON fixture.sale_state = sales.status
		JOIN catalog.products AS product ON product.slug = fixture.product_slug
		JOIN catalog.offers AS offer ON offer.product_id = product.id
		JOIN catalog.sellers AS seller ON seller.id = offer.seller_id AND seller.slug = 'demo-extra-a';

		UPDATE catalog.keys
		SET status = 'sold', order_item_id = item.id
		FROM orders.items AS item JOIN orders.orders AS sale ON sale.id = item.order_id
		WHERE sale.status = 'placed' AND catalog.keys.id = (
			SELECT id FROM catalog.keys WHERE offer_id = item.offer_id ORDER BY id LIMIT 1
		);
		UPDATE catalog.keys
		SET status = 'reserved', reserved_by_checkout_id = sale.checkout_attempt_id, reserved_until = now() - interval '1 minute'
		FROM orders.items AS item JOIN orders.orders AS sale ON sale.id = item.order_id
		WHERE sale.status = 'placed' AND catalog.keys.id = (
			SELECT id FROM catalog.keys WHERE offer_id = item.offer_id AND status = 'available' ORDER BY id LIMIT 1
		);
		UPDATE catalog.keys
		SET status = 'reserved', reserved_by_checkout_id = (
			SELECT id FROM checkout.attempts WHERE idempotency_key = 'seed-test'
		), reserved_until = now() + interval '1 hour'
		WHERE offer_id = (
			SELECT offer.id FROM catalog.offers AS offer
			JOIN catalog.products AS product ON product.id = offer.product_id AND product.slug = 'demo-game'
			JOIN catalog.sellers AS seller ON seller.id = offer.seller_id AND seller.slug = 'fixture-seller-one'
		);
		UPDATE catalog.offers AS offer SET active = false FROM catalog.products AS product, catalog.sellers AS seller
		WHERE offer.product_id = product.id AND offer.seller_id = seller.id
		  AND ((product.slug = 'demo-game' AND seller.slug = 'demo-extra-b')
		       OR (product.slug = 'demo-card' AND seller.slug = 'demo-extra-a'));
		UPDATE catalog.offers AS offer SET price_cents = 800 FROM catalog.sellers AS seller
		WHERE offer.seller_id = seller.id AND seller.slug = 'fixture-seller-two';
	`); err != nil {
		t.Fatalf("insert sales and stock fixtures: %v", err)
	}
	offers, err := catalog.NewStore(pool).GetActiveProductOffers(ctx, "demo-game")
	if err != nil || len(offers) != 3 {
		t.Fatalf("active game offers = %+v, %v; want three", offers, err)
	}
	for index, want := range []struct {
		seller string
		price  int64
		stock  int64
		sales  int64
		rating *float64
	}{
		{seller: "fixture-seller-one", price: 700},
		{seller: "demo-extra-a", price: 800, stock: 1, sales: 5, rating: new(4.8)},
		{seller: "fixture-seller-two", price: 800, stock: 3, rating: new(4.25)},
	} {
		got := offers[index]
		if got.ID == uuid.Nil || got.Seller.Slug != want.seller || got.PriceCents != want.price ||
			got.Stock != want.stock || got.Seller.Sales != want.sales || !reflect.DeepEqual(got.Seller.Rating, want.rating) {
			t.Errorf("offer %d = %+v, want %+v", index, got, want)
		}
	}
}

func seedFixture() snapshot.Snapshot {
	promo := int64(800)
	return snapshot.Snapshot{
		Version: snapshot.Version, Source: snapshot.Synthetic, Currency: snapshot.Currency,
		Products: []snapshot.Product{
			{
				Slug: "demo-game", Name: "Demo Game", Kind: "game", Platform: "Steam",
				Regions:     []snapshot.Region{{Code: "global", Name: "Global"}},
				Genres:      []snapshot.Genre{{Code: "action", Name: "Action"}},
				Description: new("Demo description"),
				Gallery: []snapshot.ProductImage{
					{URL: "/z-cover.webp", Alt: "Cover artwork"}, {URL: "/a-screenshot.webp", Alt: "A screenshot"},
				},
				ActivationSteps: []string{"Redeem your key"},
			},
			{
				Slug: "demo-card", Name: "Demo Card", Kind: "gift_card", Platform: "Xbox",
				Regions: []snapshot.Region{{Code: "europe", Name: "Europe"}},
			},
		},
		Sellers: []snapshot.Seller{
			{Slug: "fixture-seller-one", Name: "Fixture Seller One"},
			{Slug: "fixture-seller-two", Name: "Fixture Seller Two", RatingHundredths: new(425)},
		},
		Offers: []snapshot.Offer{
			{ProductSlug: "demo-game", SellerSlug: "fixture-seller-one", PriceCents: 1000, PromotionalPriceCents: &promo},
			{ProductSlug: "demo-game", SellerSlug: "fixture-seller-two", PriceCents: 1200},
			{ProductSlug: "demo-card", SellerSlug: "fixture-seller-one", PriceCents: 2000},
		},
		HomeBlocks: []snapshot.HomeBlock{
			{Slug: "demo-featured", Title: "Featured", ProductSlugs: []string{"demo-game", "demo-card"}},
			{Slug: "demo-gems", Title: "Gems", ProductSlugs: []string{"demo-game"}},
		},
		Banners: []snapshot.Banner{
			{Slug: "demo-sale", Title: "Sale", ImageURL: "/sale.png", Href: "/"},
			{Slug: "demo-gifts", Title: "Gifts", ImageURL: "/gifts.png", Href: "/"},
		},
	}
}

func catalogSeedCipher(t *testing.T) *keycipher.Cipher {
	t.Helper()
	cipher, err := keycipher.New(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	return cipher
}

func applySeed(t *testing.T, ctx context.Context, pool *pgxpool.Pool, data snapshot.Snapshot) {
	t.Helper()
	if err := seed.Apply(ctx, pool, data, catalogSeedCipher(t)); err != nil {
		t.Fatalf("apply seed: %v", err)
	}
}

func assertPrices(t *testing.T, ctx context.Context, pool *pgxpool.Pool, want []int64) {
	t.Helper()
	var got []int64
	err := pool.QueryRow(ctx, `
		SELECT array_agg(offer.price_cents ORDER BY offer.price_cents)
		FROM catalog.offers AS offer JOIN catalog.products AS product ON product.id = offer.product_id
		WHERE offer.active AND product.slug = 'demo-game'
	`).Scan(&got)
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("active game prices = (%v, %v), want %v", got, err, want)
	}
}

func assertSeedCounts(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	for table, want := range map[string]int{
		"catalog.products": 2, "catalog.sellers": 4, "catalog.offers": 7, "catalog.keys": 21,
		"catalog.product_regions": 2, "catalog.product_genres": 1, "catalog.product_images": 2,
		"home.sections": 2, "home.section_products": 3, "home.banners": 2,
		"home.home_blocks": 5, "home.new_releases": 1,
	} {
		var got int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&got); err != nil || got != want {
			t.Fatalf("%s count = (%d, %v), want %d", table, got, err, want)
		}
	}
}

func seededRows(t *testing.T, ctx context.Context, pool *pgxpool.Pool) map[string]string {
	t.Helper()
	data := make(map[string]string)
	for _, table := range []string{
		"catalog.products", "catalog.sellers", "catalog.offers", "catalog.keys",
		"catalog.product_regions", "catalog.product_genres", "catalog.product_images",
		"home.sections", "home.section_products", "home.banners",
		"home.home_blocks", "home.new_releases",
	} {
		var rows string
		err := pool.QueryRow(ctx, "SELECT jsonb_agg(to_jsonb(row) ORDER BY to_jsonb(row))::text FROM "+table+" AS row").Scan(&rows)
		if err != nil {
			t.Fatalf("capture %s: %v", table, err)
		}
		data[table] = rows
	}
	return data
}

func seedEntityIDs(t *testing.T, ctx context.Context, pool *pgxpool.Pool) map[string][]uuid.UUID {
	t.Helper()
	ids := make(map[string][]uuid.UUID)
	for _, table := range []string{
		"catalog.products", "catalog.sellers", "catalog.offers", "catalog.keys", "home.sections", "home.banners",
	} {
		var values []uuid.UUID
		if err := pool.QueryRow(ctx, "SELECT array_agg(id ORDER BY id) FROM "+table).Scan(&values); err != nil {
			t.Fatalf("read %s IDs: %v", table, err)
		}
		ids[table] = values
	}
	return ids
}
