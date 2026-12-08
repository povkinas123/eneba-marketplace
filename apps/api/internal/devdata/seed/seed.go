// Package seed loads development catalog and merchandising data into PostgreSQL.
package seed

import (
	"context"
	"crypto/sha256"
	"fmt"
	"strconv"
	"strings"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// The lock serializes two seeds against the same local database.
	advisoryLockID    int64 = 0x454e454241534545
	inventoryPerOffer int   = 3
)

var (
	demoInventoryNamespace = uuid.MustParse("aa593799-0bdf-44eb-a95f-d5755d4cb696")
	demoSellers            = []struct {
		seller snapshot.Seller
		margin int64
	}{
		{seller: snapshot.Seller{Slug: snapshot.ExtraSellerA, Name: "Demo Seller A"}, margin: 100},
		{seller: snapshot.Seller{Slug: snapshot.ExtraSellerB, Name: "Demo Seller B"}, margin: 200},
	}
)

// Apply validates and loads the snapshot in one transaction on a migrated database.
func Apply(ctx context.Context, pool *pgxpool.Pool, data snapshot.Snapshot) error {
	if err := data.Validate(); err != nil {
		return fmt.Errorf("validate seed snapshot: %w", err)
	}
	if err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", advisoryLockID); err != nil {
			return fmt.Errorf("lock seed transaction: %w", err)
		}
		// Defer the unique position constraints to allow reordering existing rows.
		if _, err := tx.Exec(ctx, "SET CONSTRAINTS ALL DEFERRED"); err != nil {
			return fmt.Errorf("defer merchandising position checks: %w", err)
		}

		products, err := upsertProducts(ctx, tx, data.Products)
		if err != nil {
			return err
		}
		if err := upsertOffers(ctx, tx, data, products); err != nil {
			return err
		}
		if data.Source == snapshot.Synthetic {
			if err := seedSyntheticReleases(ctx, tx, data.Products, products); err != nil {
				return fmt.Errorf("seed synthetic release dates: %w", err)
			}
		}

		for position, block := range data.HomeBlocks {
			if err := upsertHomeBlock(ctx, tx, block, position+1, products); err != nil {
				return fmt.Errorf("upsert home block %q: %w", block.Slug, err)
			}
		}
		for position, banner := range data.Banners {
			if err := upsertBanner(ctx, tx, banner, position+1); err != nil {
				return fmt.Errorf("upsert banner %q: %w", banner.Slug, err)
			}
		}
		return nil
	}); err != nil {
		return fmt.Errorf("seed PostgreSQL: %w", err)
	}
	return nil
}

func upsertProducts(ctx context.Context, tx pgx.Tx, products []snapshot.Product) (map[string]uuid.UUID, error) {
	ids := make(map[string]uuid.UUID, len(products))
	for _, product := range products {
		regions := make([]string, 0, len(product.Regions))
		for _, region := range product.Regions {
			regions = append(regions, region.Name)
		}
		var id uuid.UUID
		err := tx.QueryRow(ctx, `
			INSERT INTO catalog.products (slug, name, platform, region, image_url, active)
			VALUES ($1, $2, $3, $4, $5, true)
			ON CONFLICT (slug) DO UPDATE SET
				name = EXCLUDED.name, platform = EXCLUDED.platform, region = EXCLUDED.region,
				image_url = EXCLUDED.image_url, active = EXCLUDED.active
			RETURNING id
		`, product.Slug, product.Name, product.Platform, strings.Join(regions, ", "), product.ImageURL).Scan(&id)
		if err != nil {
			return nil, fmt.Errorf("upsert product %q: %w", product.Slug, err)
		}
		ids[product.Slug] = id
	}
	return ids, nil
}

func upsertOffers(ctx context.Context, tx pgx.Tx, data snapshot.Snapshot, products map[string]uuid.UUID) error {
	sellers := make(map[string]uuid.UUID, len(data.Sellers)+len(demoSellers))
	for _, seller := range data.Sellers {
		id, err := upsertSeller(ctx, tx, seller)
		if err != nil {
			return err
		}
		sellers[seller.Slug] = id
	}
	for _, demo := range demoSellers {
		id, err := upsertSeller(ctx, tx, demo.seller)
		if err != nil {
			return err
		}
		sellers[demo.seller.Slug] = id
	}

	lowestPrices := make(map[string]int64, len(products))
	for _, offer := range data.Offers {
		price := offer.EffectivePriceCents()
		if lowest, present := lowestPrices[offer.ProductSlug]; !present || price < lowest {
			lowestPrices[offer.ProductSlug] = price
		}
		if err := upsertOffer(ctx, tx, products[offer.ProductSlug], sellers[offer.SellerSlug], price, offer.MSRPCents, offer.ProductSlug+"/"+offer.SellerSlug); err != nil {
			return fmt.Errorf("upsert offer for %q from %q: %w", offer.ProductSlug, offer.SellerSlug, err)
		}
	}
	for _, product := range data.Products {
		lowest := lowestPrices[product.Slug]
		for _, demo := range demoSellers {
			price := lowest + demo.margin
			if err := upsertOffer(ctx, tx, products[product.Slug], sellers[demo.seller.Slug], price, nil, product.Slug+"/"+demo.seller.Slug); err != nil {
				return fmt.Errorf("upsert demo offer for %q from %q: %w", product.Slug, demo.seller.Slug, err)
			}
		}
	}
	return nil
}

func upsertSeller(ctx context.Context, tx pgx.Tx, seller snapshot.Seller) (uuid.UUID, error) {
	var id uuid.UUID
	err := tx.QueryRow(ctx, `
		INSERT INTO catalog.sellers (slug, name) VALUES ($1, $2)
		ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
		RETURNING id
	`, seller.Slug, seller.Name).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("upsert seller %q: %w", seller.Slug, err)
	}
	return id, nil
}

func upsertOffer(ctx context.Context, tx pgx.Tx, productID, sellerID uuid.UUID, price int64, msrp *int64, inventoryIdentity string) error {
	var offerID uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO catalog.offers (product_id, seller_id, price_cents, msrp_cents, active)
		VALUES ($1, $2, $3, $4, true)
		ON CONFLICT (product_id, seller_id) DO UPDATE SET
			price_cents = EXCLUDED.price_cents, msrp_cents = EXCLUDED.msrp_cents, active = EXCLUDED.active
		RETURNING id
	`, productID, sellerID, price, msrp).Scan(&offerID); err != nil {
		return err
	}

	for slot := 1; slot <= inventoryPerOffer; slot++ {
		id := uuid.NewSHA1(demoInventoryNamespace, []byte(inventoryIdentity+"/"+strconv.Itoa(slot)))
		// Test inventory exercises stock state. The payload is a non-redeemable marker.
		marker := sha256.Sum256([]byte("eneba.local/dev-seed/inventory/" + id.String()))
		if _, err := tx.Exec(ctx, `
			INSERT INTO catalog.keys (id, offer_id, ciphertext) VALUES ($1, $2, $3)
			ON CONFLICT (id) DO NOTHING
		`, id, offerID, marker[:]); err != nil {
			return fmt.Errorf("insert synthetic inventory: %w", err)
		}
	}
	return nil
}

func seedSyntheticReleases(ctx context.Context, tx pgx.Tx, products []snapshot.Product, ids map[string]uuid.UUID) error {
	games := make([]uuid.UUID, 0, len(products))
	for _, product := range products {
		if product.Kind == "game" {
			games = append(games, ids[product.Slug])
		}
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO home.new_releases (product_id, released_on)
		SELECT product_id, current_date - (position::integer - 1) % 30
		FROM unnest($1::uuid[]) WITH ORDINALITY AS games(product_id, position)
		ON CONFLICT (product_id) DO NOTHING
	`, games)
	return err
}

func upsertHomeBlock(ctx context.Context, tx pgx.Tx, block snapshot.HomeBlock, position int, products map[string]uuid.UUID) error {
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO home.sections (slug, title, position, active) VALUES ($1, $2, $3, true)
		ON CONFLICT (slug) DO UPDATE SET
			title = EXCLUDED.title, position = EXCLUDED.position, active = EXCLUDED.active
		RETURNING id
	`, block.Slug, block.Title, position).Scan(&id); err != nil {
		return err
	}
	members := make([]uuid.UUID, 0, len(block.ProductSlugs))
	for _, slug := range block.ProductSlugs {
		members = append(members, products[slug])
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM home.section_products
		WHERE section_id = $1 AND NOT (product_id = ANY($2::uuid[]))
	`, id, members); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO home.section_products (section_id, product_id, position)
		SELECT $1, product_id, position::integer
		FROM unnest($2::uuid[]) WITH ORDINALITY AS members(product_id, position)
		ON CONFLICT (section_id, product_id) DO UPDATE SET position = EXCLUDED.position
	`, id, members)
	return err
}

func upsertBanner(ctx context.Context, tx pgx.Tx, banner snapshot.Banner, position int) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO home.banners (slug, title, image_url, href, position, active)
		VALUES ($1, $2, $3, $4, $5, true)
		ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, image_url = EXCLUDED.image_url,
			href = EXCLUDED.href, position = EXCLUDED.position, active = EXCLUDED.active
	`, banner.Slug, banner.Title, banner.ImageURL, banner.Href, position)
	return err
}
