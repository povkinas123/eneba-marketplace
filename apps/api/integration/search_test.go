//go:build integration

package integration

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/features/search"
	"eneba.local/monorepo/apps/api/internal/platform/db"
)

func TestMarketplaceSearch(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatalf("open search test pool: %v", err)
	}
	t.Cleanup(pool.Close)
	applySeed(t, ctx, pool, snapshot.NewSynthetic())
	insertSearchFixtures(t, ctx, pool)

	searchStore := search.NewStore(pool)
	catalogStore := catalog.NewStore(pool)
	for _, test := range []struct {
		query string
		slug  string
	}{
		{"orbit workshp standard", "demo-nintendo-01"},
		{"mosslght harbor deluxe", "demo-nintendo-22"},
		{"anvl moon complete", "demo-nintendo-43"},
		{"papr caravan collector", "demo-nintendo-64"},
		{"quiet currnt standard", "demo-nintendo-05"},
		{"cinder observatry deluxe", "demo-nintendo-26"},
		{"cloud orchrd complete", "demo-nintendo-47"},
		{"amber circut collector", "demo-nintendo-68"},
		{"tin comt standard", "demo-nintendo-09"},
		{"tidal libray deluxe", "demo-nintendo-30"},
		{"lantern foundry comp", "demo-nintendo-51"},
		{"bramble sig", "demo-nintendo-12"},
		{"saltglass stat", "demo-nintendo-13"},
		{"last kit", "demo-nintendo-14"},
		{"fern assembl", "demo-nintendo-15"},
		{"eldn ring", "fixture-elden-ring"},
		{"minecraf", "fixture-minecraft"},
		{"gta 5", "fixture-gta-v"},
		{"cyberpnk", "fixture-cyberpunk-2077"},
		{"fifa", "fixture-ea-sports-fc"},
	} {
		t.Run(test.query, func(t *testing.T) {
			items, err := searchStore.Suggest(ctx, test.query, 6)
			if err != nil || len(items) == 0 || len(items) > 6 || items[0].Slug != test.slug {
				t.Fatalf("suggestions = %+v, %v; want %q first", items, err, test.slug)
			}
			page, err := catalogStore.ListProducts(ctx, catalog.ListQuery{
				SearchTerm: test.query, Sort: "relevance", Page: 1, PageSize: 6,
			})
			if err != nil || len(page.Products) == 0 || page.Products[0].Slug != test.slug {
				t.Fatalf("search results = %+v, %v; want %q first", page.Products, err, test.slug)
			}
		})
	}

	t.Run("correction distinguishes typos from prefixes and aliases", func(t *testing.T) {
		for _, test := range []struct {
			query string
			title string
		}{
			{"eldn ring", "Elden Ring"},
			{"cyberpnk", "Cyberpunk 2077"},
			{"minecraf", ""},
			{"gta 5", ""},
			{"fifa", ""},
			{"LANTERN  FOUNDRY · COMP", ""},
			{"xyzzy", ""},
		} {
			value, err := searchStore.Correction(ctx, test.query)
			if err != nil {
				t.Fatalf("correction for %q: %v", test.query, err)
			}
			if test.title == "" && value == nil {
				continue
			}
			if value == nil || *value != test.title {
				t.Errorf("correction for %q = %v; want %q", test.query, value, test.title)
			}
		}
	})

	t.Run("short terms only match prefixes", func(t *testing.T) {
		items, err := searchStore.Suggest(ctx, "cy", 6)
		if err != nil || len(items) != 1 || items[0].Slug != "fixture-cyberpunk-2077" {
			t.Fatalf("short prefix suggestions = %+v, %v; want Cyberpunk only", items, err)
		}
	})

	t.Run("search filters and facets share the search scope", func(t *testing.T) {
		const term = "fern assembly"
		query := catalog.ListQuery{
			Filters:    catalog.Filters{Platform: []string{"Steam"}},
			SearchTerm: term, Sort: "relevance", Page: 1, PageSize: 2,
		}
		first, err := catalogStore.ListProducts(ctx, query)
		if err != nil || len(first.Products) != 2 || first.Total != 4 || first.Facets.Total != first.Total {
			t.Fatalf("first page = %+v, %v; want two items of four", first, err)
		}
		query.Page = 2
		second, err := catalogStore.ListProducts(ctx, query)
		if err != nil || len(second.Products) != 2 || second.Total != first.Total {
			t.Fatalf("second page = %+v, %v; want remaining two items", second, err)
		}
		got := []string{first.Products[0].Slug, first.Products[1].Slug, second.Products[0].Slug, second.Products[1].Slug}
		if want := []string{"demo-steam-15", "demo-steam-35", "demo-steam-55", "demo-steam-75"}; !slices.Equal(got, want) {
			t.Fatalf("ordered pages = %v; want %v", got, want)
		}
		const limit int64 = 1500
		query.MaxPriceCents = new(limit)
		query.Page = 1
		page, err := catalogStore.ListProducts(ctx, query)
		if err != nil || page.Total != 1 {
			t.Fatalf("price-filtered page = %+v, %v; want one item", page, err)
		}
		live, err := catalogStore.FacetCountsForSearch(ctx, query.Filters, term)
		if err != nil || !reflect.DeepEqual(live, page.Facets) {
			t.Fatalf("live search facets = %+v, %v; want %+v", live, err, page.Facets)
		}
		if len(live.Platform) != 4 || live.MaxPriceCents == nil || *live.MaxPriceCents <= limit {
			t.Fatalf("self-excluding facets lost matching platforms or price domain: %+v", live)
		}
	})

	t.Run("stocked price and inactive detail visibility", func(t *testing.T) {
		product, err := catalogStore.GetActiveProductBySlug(ctx, "demo-nintendo-01")
		if err != nil || product.LowestPriceCents == nil || *product.LowestPriceCents != 499 {
			t.Fatalf("stocked detail = %+v, %v; want price 499", product, err)
		}
		soldOut, err := catalogStore.GetActiveProductBySlug(ctx, "fixture-elden-ring")
		if err != nil || soldOut.LowestPriceCents != nil {
			t.Fatalf("sold-out detail = %+v, %v; want no price", soldOut, err)
		}
		if _, err := catalogStore.GetActiveProductBySlug(ctx, "fixture-inactive-eldn-ring"); !errors.Is(err, catalog.ErrProductNotFound) {
			t.Fatalf("get inactive detail: %v; want not found", err)
		}
	})
}

func insertSearchFixtures(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	_, err := pool.Exec(ctx, `
		INSERT INTO catalog.products (slug, name, platform, region, kind, search_aliases, active)
		VALUES
			('fixture-elden-ring', 'Elden Ring', 'Steam', 'Global', 'game', '', true),
			('fixture-minecraft', 'Minecraft', 'Xbox', 'Global', 'game', '', true),
			('fixture-gta-v', 'Grand Theft Auto V', 'Steam', 'Global', 'game', 'gta 5 gta v', true),
			('fixture-cyberpunk-2077', 'Cyberpunk 2077', 'Steam', 'Global', 'game', '', true),
			('fixture-ea-sports-fc', 'EA Sports FC', 'PlayStation', 'Global', 'game', 'fifa ea fc', true),
			('fixture-inactive-eldn-ring', 'Eldn Ring', 'Steam', 'Global', 'game', '', false);
	`)
	if err != nil {
		t.Fatalf("insert search fixtures: %v", err)
	}
}
