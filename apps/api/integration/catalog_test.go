//go:build integration

package integration

import (
	"context"
	"errors"
	"reflect"
	"strings"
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
		Platform:        "Other Platform",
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
		if product.Description == nil || strings.TrimSpace(*product.Description) == "" || len(product.ActivationSteps) == 0 {
			t.Errorf("legacy Steam game is missing product copy: %+v", product)
		}
		offers, err := store.GetActiveProductOffers(ctx, product.Slug)
		if err != nil || len(offers) != 0 {
			t.Errorf("lookup active product with no offers = %+v, %v; want empty", offers, err)
		}
	})

	t.Run("fills missing copy without overwriting authored fields", func(t *testing.T) {
		if _, err := pool.Exec(ctx, `
			INSERT INTO catalog.products (slug, name, platform, region, kind, description, activation_steps)
			VALUES ('legacy-game', 'Legacy Game', 'Steam', 'Global', 'game', E'\n\t', ARRAY['Use the game guide.']),
			       ('legacy-gift-card', 'Legacy Gift Card', 'Gift Card', 'Global', 'gift_card',
			        'A gift card with existing copy.', ARRAY[' ', E'\t'])
		`); err != nil {
			t.Fatalf("insert sparse catalog fixtures: %v", err)
		}

		game, err := store.GetActiveProductBySlug(ctx, "legacy-game")
		if err != nil {
			t.Fatal(err)
		}
		if game.Description == nil || strings.TrimSpace(*game.Description) == "" {
			t.Errorf("legacy game is missing a description: %+v", game)
		}
		if !reflect.DeepEqual(game.ActivationSteps, []string{"Use the game guide."}) {
			t.Errorf("legacy game activation steps = %q, want authored steps", game.ActivationSteps)
		}

		card, err := store.GetActiveProductBySlug(ctx, "legacy-gift-card")
		if err != nil {
			t.Fatal(err)
		}
		if card.Description == nil || *card.Description != "A gift card with existing copy." {
			t.Errorf("legacy gift card is missing its authored description: %+v", card)
		}
		if len(card.ActivationSteps) == 0 || strings.TrimSpace(card.ActivationSteps[0]) == "" {
			t.Errorf("legacy gift card activation steps = %q, want populated steps", card.ActivationSteps)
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
