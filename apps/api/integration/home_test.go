//go:build integration

package integration

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/home"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/bestsellers"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestHomeProviders(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	config := startPostgres(t, ctx)
	_, migrations := newMigrationProvider(t, config)
	migrateUp(t, ctx, migrations)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatalf("open homepage test pool: %v", err)
	}
	t.Cleanup(pool.Close)
	data := seedFixture()
	msrp := int64(1300)
	cardMSRP := int64(2600)
	data.Offers[0].MSRPCents = &msrp
	data.Offers[2].MSRPCents = &cardMSRP
	applySeed(t, ctx, pool, data)

	service := home.NewService(pool)

	t.Run("hero banners use active banner positions", func(t *testing.T) {
		execHomeFixture(t, ctx, pool, `
			INSERT INTO home.banners (slug, title, image_url, href, position, active)
			VALUES ('hidden', 'Hidden', '/hidden.png', '/', 3, false);
		`)
		banners, err := service.HeroBanner(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(banners) != 2 || banners[0].Slug != "demo-sale" ||
			banners[0].ImageURL != "/sale.png" || banners[0].Href != "/" || banners[1].Slug != "demo-gifts" {
			t.Fatalf("unexpected banners: %+v", banners)
		}
	})

	t.Run("deals rank the lowest qualifying prices by discount percentage", func(t *testing.T) {
		t.Cleanup(func() { applySeed(t, ctx, pool, data) })
		execHomeFixture(t, ctx, pool, `
			UPDATE catalog.offers AS offer SET price_cents = 700
			FROM catalog.products AS product, catalog.sellers AS seller
			WHERE offer.product_id = product.id AND product.slug = 'demo-game'
			  AND offer.seller_id = seller.id AND seller.slug = 'demo-extra-a';
		`)
		products, err := service.Deals(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(products) != 2 || products[0].Slug != "demo-game" || products[0].PriceCents != 800 ||
			products[0].ReferencePriceCents == nil || *products[0].ReferencePriceCents != msrp ||
			products[1].Slug != "demo-card" {
			t.Fatalf("unexpected deals: %+v", products)
		}
		execHomeFixture(t, ctx, pool, `
			DELETE FROM catalog.keys
			WHERE offer_id IN (SELECT id FROM catalog.offers WHERE msrp_cents IS NOT NULL);
		`)
		if products, err := service.Deals(ctx); err != nil || len(products) != 0 {
			t.Fatalf("out-of-stock discount yielded deals: %+v, %v", products, err)
		}
	})

	t.Run("new releases use editorial dates and current stock", func(t *testing.T) {
		execHomeFixture(t, ctx, pool, `
			INSERT INTO home.new_releases (product_id, released_on)
			SELECT id, current_date + 1 FROM catalog.products WHERE slug = 'demo-card';
		`)
		var releaseDate string
		if err := pool.QueryRow(ctx, "SELECT current_date::text").Scan(&releaseDate); err != nil {
			t.Fatal(err)
		}
		products, err := service.NewReleases(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(products) != 1 || products[0].Slug != "demo-game" ||
			products[0].ReleasedOn.Format(time.DateOnly) != releaseDate || products[0].PriceCents != 800 {
			t.Fatalf("unexpected new releases: %+v", products)
		}
	})

	t.Run("category tiles use active sections", func(t *testing.T) {
		execHomeFixture(t, ctx, pool, "UPDATE home.sections SET active = false WHERE slug = 'demo-gems'")
		tiles, err := service.CategoryTiles(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(tiles) != 1 || tiles[0].Slug != "demo-featured" || tiles[0].Title != "Featured" {
			t.Fatalf("unexpected category tiles: %+v", tiles)
		}
	})

	t.Run("bestsellers change when the materialized ranking refreshes", func(t *testing.T) {
		if products, err := service.Bestsellers(ctx); err != nil || len(products) != 0 {
			t.Fatalf("initial bestsellers: %+v, %v", products, err)
		}
		execHomeFixture(t, ctx, pool, homeSalesFixture)
		if products, err := service.Bestsellers(ctx); err != nil || len(products) != 0 {
			t.Fatalf("unrefreshed bestsellers: %+v, %v", products, err)
		}
		if err := bestsellers.Refresh(ctx, pool); err != nil {
			t.Fatalf("refresh sales: %v", err)
		}
		products, err := service.Bestsellers(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(products) != 2 || products[0].Slug != "demo-card" || products[1].Slug != "demo-game" ||
			products[1].PriceCents != 800 {
			t.Fatalf("unexpected bestseller ranks: %+v", products)
		}
	})

	t.Run("layout lists enabled rows in position order", func(t *testing.T) {
		execHomeFixture(t, ctx, pool, `
			UPDATE home.home_blocks SET position = 6 WHERE slug = 'hero-banner';
			UPDATE home.home_blocks SET active = false WHERE slug = 'deals';
			INSERT INTO home.home_blocks (slug, block_type, title, position)
			VALUES ('future', 'future_block', 'Future title', 1);
		`)
		blocks, err := service.Layout(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var types []string
		for _, block := range blocks {
			types = append(types, block.Type)
		}
		if !slices.Equal(types, []string{"future_block", "bestsellers", "new_releases", "category_tiles", "hero_banner"}) {
			t.Fatalf("unexpected layout: %+v", blocks)
		}
		if _, err := service.Deals(ctx); !errors.Is(err, home.ErrBlockNotFound) {
			t.Fatalf("disabled deals error = %v, want ErrBlockNotFound", err)
		}
	})
}

func execHomeFixture(t *testing.T, ctx context.Context, pool *pgxpool.Pool, query string) {
	t.Helper()
	if _, err := pool.Exec(ctx, query); err != nil {
		t.Fatalf("apply homepage fixture: %v", err)
	}
}

const homeSalesFixture = `
WITH fixtures AS (
	SELECT gen_random_uuid() AS buyer_id, gen_random_uuid() AS cart_id,
	       gen_random_uuid() AS checkout_id, gen_random_uuid() AS order_id, purchase.*
	FROM (VALUES
		('demo-card', 'placed', 4, 1),
		('demo-card', 'fulfilled', 3, 1),
		('demo-game', 'fulfilled', 5, 1),
		('demo-game', 'cancelled', 20, 1),
		('demo-game', 'fulfilled', 20, 31)
	) AS purchase(product_slug, status, quantity, days_ago)
), buyers AS (
	INSERT INTO account.profiles (id) SELECT buyer_id FROM fixtures RETURNING id
), carts AS (
	INSERT INTO cart.carts (id, profile_id, status)
	SELECT cart_id, buyer_id, 'checked_out' FROM fixtures JOIN buyers ON id = buyer_id
	RETURNING id
), attempts AS (
	INSERT INTO checkout.attempts (id, cart_id, profile_id, idempotency_key, status)
	SELECT checkout_id, cart_id, buyer_id, 'home-test', 'completed'
	FROM fixtures JOIN carts ON id = cart_id RETURNING id
), sales AS (
	INSERT INTO orders.orders (id, checkout_attempt_id, status, total_cents, created_at)
	SELECT order_id, checkout_id, fixtures.status, quantity * 1000, now() - days_ago * interval '1 day'
	FROM fixtures JOIN attempts ON id = checkout_id RETURNING id
)
INSERT INTO orders.items (order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
SELECT order_id, offer.id, product.name, seller.name, quantity, 1000
FROM fixtures JOIN sales ON sales.id = fixtures.order_id
JOIN catalog.products AS product ON product.slug = fixtures.product_slug
JOIN catalog.sellers AS seller ON seller.slug = 'demo-extra-a'
JOIN catalog.offers AS offer ON offer.product_id = product.id AND offer.seller_id = seller.id;
`
