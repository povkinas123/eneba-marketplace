//go:build integration

package integration

import (
	"cmp"
	"context"
	"reflect"
	"slices"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/platform/db"
)

type storeFixtureProduct struct {
	snapshot.Product
	price      *int64
	newestRank int
	nameRank   int
}

func TestCatalogListing(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatalf("open catalog test pool: %v", err)
	}
	t.Cleanup(pool.Close)

	data := snapshot.NewSynthetic()
	data.Products[0].Regions = append(data.Products[0].Regions, snapshot.Region{Code: "europe", Name: "Europe"})
	applySeed(t, ctx, pool, data)
	if _, err := pool.Exec(ctx, `
		UPDATE catalog.products SET created_at = created_at + interval '1 day'
		WHERE slug = 'demo-steam-01';
		UPDATE catalog.products
		SET name = CASE slug WHEN 'demo-steam-01' THEN 'a Test Title' ELSE 'A Test Title' END
		WHERE slug IN ('demo-steam-01', 'demo-steam-02');
		INSERT INTO catalog.products (slug, name, platform, region, created_at, active)
		SELECT 'legacy-' || entry.slug, entry.name, 'Steam', 'Global', product.created_at, entry.active
		FROM catalog.products AS product
		CROSS JOIN (VALUES ('active', 'Legacy Product', true), ('inactive', 'Hidden Product', false))
			AS entry(slug, name, active)
		WHERE product.slug = 'demo-steam-02';
		UPDATE catalog.offers AS offer SET active = false
		FROM catalog.products AS product, catalog.sellers AS seller
		WHERE product.slug = 'demo-steam-01' AND seller.slug = 'demo-store'
		  AND offer.product_id = product.id AND offer.seller_id = seller.id;
		UPDATE catalog.offers AS offer SET price_cents = 0
		FROM catalog.products AS product, catalog.sellers AS seller
		WHERE product.slug = 'demo-steam-02' AND seller.slug = 'demo-store'
		  AND offer.product_id = product.id AND offer.seller_id = seller.id;
		DELETE FROM catalog.keys AS inventory USING catalog.offers AS offer, catalog.products AS product
		WHERE product.slug = 'demo-xbox-01' AND offer.product_id = product.id AND inventory.offer_id = offer.id;
	`); err != nil {
		t.Fatalf("prepare catalog listing fixtures: %v", err)
	}

	fixtures := catalogListingFixtures(data)
	// Match the database collation for punctuation and accents in snapshot names.
	var sortedNames []string
	if err := pool.QueryRow(ctx, `
		SELECT array_agg(slug ORDER BY lower(name), slug) FROM catalog.products WHERE active
	`).Scan(&sortedNames); err != nil {
		t.Fatalf("load local catalog name order: %v", err)
	}
	nameRanks := make(map[string]int, len(sortedNames))
	for i, slug := range sortedNames {
		nameRanks[slug] = i
	}
	for i, product := range fixtures {
		fixtures[i].nameRank = nameRanks[product.Slug]
	}
	store := catalog.NewStore(pool)
	zero, minPrice, maxPrice := int64(0), int64(900), int64(2400)
	cases := []struct {
		name    string
		filters catalog.Filters
	}{
		{"unfiltered", catalog.Filters{}},
		{"platform OR", catalog.Filters{Platform: []string{"Steam", "Xbox"}}},
		{"region OR", catalog.Filters{Region: []string{"global", "europe"}}},
		{"genre OR", catalog.Filters{Genre: []string{"action", "adventure"}}},
		{"gift cards", catalog.Filters{Type: []string{"gift_card"}}},
		{"range", catalog.Filters{MinPriceCents: &minPrice, MaxPriceCents: &maxPrice}},
		{"zero boundary", catalog.Filters{MinPriceCents: &zero, MaxPriceCents: &zero}},
		{"all filters", catalog.Filters{
			Platform: []string{"Steam", "Xbox"}, Region: []string{"europe"},
			Genre: []string{"action", "adventure"}, Type: []string{"game"},
			MinPriceCents: &minPrice, MaxPriceCents: &maxPrice,
		}},
		{"no matches", catalog.Filters{Genre: []string{"not-a-seeded-genre"}}},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			matches := matchingCatalogFixtures(fixtures, test.filters)
			for _, sort := range []string{"name_asc", "price_asc", "price_desc", "newest"} {
				t.Run(sort, func(t *testing.T) {
					slices.SortFunc(matches, func(a, b storeFixtureProduct) int { return compareStoreFixtures(a, b, sort) })
					for _, page := range []int32{1, 2, 100} {
						const size = 17
						got, err := store.ListProducts(ctx, catalog.ListQuery{
							Filters: test.filters, Sort: sort, Page: page, PageSize: size,
						})
						if err != nil {
							t.Fatalf("list page %d: %v", page, err)
						}
						start := min(int(page-1)*size, len(matches))
						end := min(start+size, len(matches))
						verifyStorePage(t, got, matches[start:end], int64(len(matches)))
					}
				})
			}
		})
	}

	t.Run("disjunctive facets and live price", func(t *testing.T) {
		filters := catalog.Filters{
			Platform: []string{"Steam"}, Genre: []string{"puzzle"},
			Region: []string{"europe"}, Type: []string{"game"},
			MinPriceCents: &minPrice, MaxPriceCents: &maxPrice,
		}
		facets, err := store.FacetCounts(ctx, filters)
		if err != nil {
			t.Fatal(err)
		}
		want := expectedStoreFacets(fixtures, filters)
		got := []map[string]int64{
			facetOptionCounts(facets.Platform), facetOptionCounts(facets.Region),
			facetOptionCounts(facets.Genre), facetOptionCounts(facets.Type),
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("facet counts = %v, want %v", got, want)
		}
		if facets.Total != int64(len(matchingCatalogFixtures(fixtures, filters))) {
			t.Fatalf("facet total = %d, want the count with all filters", facets.Total)
		}
		filters.MinPriceCents, filters.MaxPriceCents = nil, nil
		matches := matchingCatalogFixtures(fixtures, filters)
		slices.SortFunc(matches, func(a, b storeFixtureProduct) int { return compareStoreFixtures(a, b, "price_asc") })
		if len(matches) == 0 || !reflect.DeepEqual(facets.MinPriceCents, matches[0].price) ||
			!reflect.DeepEqual(facets.MaxPriceCents, matches[len(matches)-1].price) {
			t.Fatalf("price extent does not match the catalog scope without price bounds: %+v", facets)
		}
	})
}

func catalogListingFixtures(data snapshot.Snapshot) []storeFixtureProduct {
	prices := make(map[string]*int64, len(data.Offers))
	for _, offer := range data.Offers {
		price := offer.EffectivePriceCents()
		switch offer.ProductSlug {
		case "demo-steam-01":
			price += 100
		case "demo-steam-02":
			price = 0
		case "demo-xbox-01":
			continue
		}
		prices[offer.ProductSlug] = &price
	}
	fixtures := []storeFixtureProduct{{Product: snapshot.Product{
		Slug: "legacy-active", Name: "Legacy Product", Platform: "Steam",
	}}}
	for _, product := range data.Products {
		fixture := storeFixtureProduct{Product: product, price: prices[product.Slug]}
		if product.Slug == "demo-steam-01" {
			fixture.newestRank = 1
		}
		fixtures = append(fixtures, fixture)
	}
	return fixtures
}

func matchingCatalogFixtures(products []storeFixtureProduct, filters catalog.Filters) []storeFixtureProduct {
	var matches []storeFixtureProduct
	for _, product := range products {
		if len(filters.Platform) > 0 && !slices.Contains(filters.Platform, product.Platform) ||
			len(filters.Type) > 0 && !slices.Contains(filters.Type, product.Kind) ||
			len(filters.Region) > 0 && !slices.ContainsFunc(product.Regions, func(region snapshot.Region) bool {
				return slices.Contains(filters.Region, region.Code)
			}) ||
			len(filters.Genre) > 0 && !slices.ContainsFunc(product.Genres, func(genre snapshot.Genre) bool {
				return slices.Contains(filters.Genre, genre.Code)
			}) ||
			filters.MinPriceCents != nil && (product.price == nil || *product.price < *filters.MinPriceCents) ||
			filters.MaxPriceCents != nil && (product.price == nil || *product.price > *filters.MaxPriceCents) {
			continue
		}
		matches = append(matches, product)
	}
	return matches
}

func compareStoreFixtures(a, b storeFixtureProduct, sort string) int {
	var order int
	switch sort {
	case "name_asc":
		order = cmp.Compare(a.nameRank, b.nameRank)
	case "newest":
		order = cmp.Compare(b.newestRank, a.newestRank)
	case "price_asc", "price_desc":
		switch {
		case a.price == nil && b.price != nil:
			return 1
		case a.price != nil && b.price == nil:
			return -1
		case a.price != nil && b.price != nil:
			order = cmp.Compare(*a.price, *b.price)
			if sort == "price_desc" {
				order = -order
			}
		}
	}
	if order == 0 {
		return cmp.Compare(a.Slug, b.Slug)
	}
	return order
}

func verifyStorePage(t *testing.T, got catalog.ProductPage, want []storeFixtureProduct, total int64) {
	t.Helper()
	if got.Total != total || got.Facets.Total != total || len(got.Products) != len(want) {
		t.Fatalf("count = %d, facet count = %d, page length = %d, want count %d and length %d",
			got.Total, got.Facets.Total, len(got.Products), total, len(want))
	}
	for i, product := range got.Products {
		expected := want[i]
		if product.Slug != expected.Slug || !reflect.DeepEqual(product.PriceCents, expected.price) {
			t.Fatalf("product %d = %s price %v, want %s price %v", i,
				product.Slug, product.PriceCents, expected.Slug, expected.price)
		}
		if expected.Kind == "" && product.Type != nil || expected.Kind != "" && (product.Type == nil || *product.Type != expected.Kind) {
			t.Fatalf("product %q type = %v, want %q", product.Slug, product.Type, expected.Kind)
		}
	}
}

func expectedStoreFacets(products []storeFixtureProduct, active catalog.Filters) []map[string]int64 {
	platforms, regions, genres, types := active, active, active, active
	platforms.Platform, regions.Region, genres.Genre, types.Type = nil, nil, nil, nil
	counts := []map[string]int64{{}, {}, {}, {}}
	for index, filters := range []catalog.Filters{platforms, regions, genres, types} {
		for _, product := range matchingCatalogFixtures(products, filters) {
			switch index {
			case 0:
				counts[index][product.Platform]++
			case 1:
				for _, region := range product.Regions {
					counts[index][region.Code]++
				}
			case 2:
				for _, genre := range product.Genres {
					counts[index][genre.Code]++
				}
			case 3:
				if product.Kind != "" {
					counts[index][product.Kind]++
				}
			}
		}
	}
	return counts
}

func facetOptionCounts(options []catalog.FacetOption) map[string]int64 {
	counts := make(map[string]int64, len(options))
	for _, option := range options {
		counts[option.Value] = option.Count
	}
	return counts
}
