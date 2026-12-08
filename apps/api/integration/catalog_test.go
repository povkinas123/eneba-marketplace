//go:build integration

package integration

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"github.com/google/uuid"
)

func TestCatalogStore(t *testing.T) {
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

	imageURL := "https://example.test/active-product.png"
	want := catalog.Product{
		ID:              uuid.New(),
		Slug:            "active-product",
		Name:            "Active Product",
		Platform:        "Steam",
		Region:          "Global",
		ImageURL:        &imageURL,
		Gallery:         []catalog.ProductImage{{URL: imageURL, Alt: "Active Product"}},
		ActivationSteps: []string{},
	}
	_, err = pool.Exec(ctx, `
		INSERT INTO catalog.products (id, slug, name, platform, region, image_url, active)
		VALUES ($1, $2, $3, $4, $5, $6, true),
		       (gen_random_uuid(), 'no-image', 'No Image', 'Steam', 'Global', NULL, true),
		       (gen_random_uuid(), 'inactive-product', 'Inactive Product', 'Steam', 'Global', NULL, false)
	`, want.ID, want.Slug, want.Name, want.Platform, want.Region, want.ImageURL)
	if err != nil {
		t.Fatalf("insert catalog fixtures: %v", err)
	}

	store := catalog.NewStore(pool)
	got, err := store.GetActiveProductBySlug(ctx, want.Slug)
	if err != nil {
		t.Fatalf("lookup active product: %v", err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("active product = %+v, want %+v", got, want)
	}

	t.Run("no image", func(t *testing.T) {
		product, err := store.GetActiveProductBySlug(ctx, "no-image")
		if err != nil {
			t.Fatalf("lookup active product without an image: %v", err)
		}
		if product.ImageURL != nil {
			t.Errorf("image URL = %q, want nil", *product.ImageURL)
		}
		offers, err := store.GetActiveProductOffers(ctx, product.Slug)
		if err != nil || len(offers) != 0 {
			t.Errorf("lookup active product with no offers = %+v, %v; want empty", offers, err)
		}
	})

	for _, slug := range []string{"inactive-product", "missing-product"} {
		t.Run(slug, func(t *testing.T) {
			_, err := store.GetActiveProductBySlug(ctx, slug)
			if !errors.Is(err, catalog.ErrProductNotFound) {
				t.Errorf("lookup %q error = %v, want %v", slug, err, catalog.ErrProductNotFound)
			}
			if _, err := store.GetActiveProductOffers(ctx, slug); !errors.Is(err, catalog.ErrProductNotFound) {
				t.Errorf("lookup offers for %q error = %v, want %v", slug, err, catalog.ErrProductNotFound)
			}
		})
	}
}
