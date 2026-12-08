//go:build integration

package integration

import (
	"context"
	"reflect"
	"slices"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/seed"
	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/platform/db"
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

	data := seedFixture()
	applySeed(t, ctx, pool, data)
	assertSeedCounts(t, ctx, pool)
	assertPrices(t, ctx, pool, []int64{800, 900, 1000, 1200})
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
	if err := seed.Apply(ctx, pool, data); err == nil {
		t.Fatal("seed succeeded despite a conflicting banner position")
	}
	if after := seededRows(t, ctx, pool); !reflect.DeepEqual(after, before) {
		t.Fatal("failed seed changed persisted rows")
	}
}

func seedFixture() snapshot.Snapshot {
	promo := int64(800)
	return snapshot.Snapshot{
		Version: snapshot.Version, Source: snapshot.Synthetic, Currency: snapshot.Currency,
		Products: []snapshot.Product{
			{
				Slug: "demo-game", Name: "Demo Game", Kind: "game", Platform: "Steam",
				Regions: []snapshot.Region{{Code: "global", Name: "Global"}},
				Genres:  []snapshot.Genre{{Code: "action", Name: "Action"}},
			},
			{
				Slug: "demo-card", Name: "Demo Card", Kind: "gift_card", Platform: "Xbox",
				Regions: []snapshot.Region{{Code: "europe", Name: "Europe"}},
			},
		},
		Sellers: []snapshot.Seller{
			{Slug: "fixture-seller-one", Name: "Fixture Seller One"},
			{Slug: "fixture-seller-two", Name: "Fixture Seller Two"},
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

func applySeed(t *testing.T, ctx context.Context, pool *pgxpool.Pool, data snapshot.Snapshot) {
	t.Helper()
	if err := seed.Apply(ctx, pool, data); err != nil {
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
		"catalog.product_regions": 2, "catalog.product_genres": 1,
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
		"catalog.product_regions", "catalog.product_genres",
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
