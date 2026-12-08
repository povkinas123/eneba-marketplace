//go:build integration

package integration

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/pressly/goose/v3"
)

func TestMigrationCycle(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()

	connection, provider := newMigrationProvider(t, startPostgres(t, ctx))

	if _, err := provider.UpTo(ctx, 4); err != nil {
		t.Fatalf("migrate to pre-search schema: %v", err)
	}
	if _, err := connection.ExecContext(ctx, `
		INSERT INTO catalog.products (slug, name, platform, region)
		VALUES ('legacy-search-product', 'Legacy · Title', 'Steam', 'Global')
	`); err != nil {
		t.Fatalf("insert pre-search product: %v", err)
	}

	if results := migrateUp(t, ctx, provider); len(results) == 0 {
		t.Fatal("first Up applied no migrations")
	}
	appliedVersion, err := provider.GetDBVersion(ctx)
	if err != nil {
		t.Fatalf("read applied migration version: %v", err)
	}
	if appliedVersion == 0 {
		t.Fatal("migration version is 0 after Up")
	}
	assertMarketplaceSchema(t, ctx, connection, true)
	assertSearchDocument(t, ctx, connection)
	assertMarketplaceConstraints(t, ctx, connection)
	assertAuthProfileLink(t, ctx, connection)
	assertProductDetailsCycle(t, ctx, connection, provider)

	if _, err := provider.DownTo(ctx, 0); err != nil {
		t.Fatalf("roll back PostgreSQL migrations: %v", err)
	}
	assertMigrationVersion(t, ctx, provider, 0)
	assertMarketplaceSchema(t, ctx, connection, false)

	migrateUp(t, ctx, provider)
	assertMigrationVersion(t, ctx, provider, appliedVersion)
	assertMarketplaceSchema(t, ctx, connection, true)
	if results := migrateUp(t, ctx, provider); len(results) != 0 {
		t.Fatalf("repeated Up applied %d migrations, want 0", len(results))
	}
}

func assertProductDetailsCycle(t *testing.T, ctx context.Context, connection *sql.DB, provider *goose.Provider) {
	t.Helper()
	assertLegacyProduct := func() {
		t.Helper()
		var metadataMissing bool
		err := connection.QueryRowContext(ctx, `
			SELECT description IS NULL AND cardinality(activation_steps) = 0
			FROM catalog.products WHERE slug = 'legacy-search-product'
		`).Scan(&metadataMissing)
		if err != nil || !metadataMissing {
			t.Fatalf("legacy product missing metadata = %t, %v; want a readable product", metadataMissing, err)
		}
	}
	assertLegacyProduct()
	if _, err := provider.DownTo(ctx, 5); err != nil {
		t.Fatalf("roll back product details migration: %v", err)
	}
	var galleryPresent bool
	var name string
	if err := connection.QueryRowContext(ctx, `
		SELECT to_regclass('catalog.product_images') IS NOT NULL, name
		FROM catalog.products WHERE slug = 'legacy-search-product'
	`).Scan(&galleryPresent, &name); err != nil || galleryPresent || name != "Legacy · Title" {
		t.Fatalf("product details rollback = %t, %q, %v; want only the legacy product", galleryPresent, name, err)
	}
	migrateUp(t, ctx, provider)
	assertLegacyProduct()
}

func assertSearchDocument(t *testing.T, ctx context.Context, connection *sql.DB) {
	t.Helper()

	var document string
	if err := connection.QueryRowContext(ctx, `
		SELECT search_text FROM catalog.products WHERE slug = 'legacy-search-product'
	`).Scan(&document); err != nil || document != "legacy title" {
		t.Fatalf("backfilled search text = %q, %v; want legacy title", document, err)
	}
	if err := connection.QueryRowContext(ctx, `
		UPDATE catalog.products SET search_aliases = 'ALTERNATE / Title'
		WHERE slug = 'legacy-search-product'
		RETURNING search_text
	`).Scan(&document); err != nil || document != "legacy title alternate title" {
		t.Fatalf("regenerated search text = %q, %v; want legacy title alternate title", document, err)
	}
}

func assertMigrationVersion(t *testing.T, ctx context.Context, provider *goose.Provider, want int64) {
	t.Helper()

	got, err := provider.GetDBVersion(ctx)
	if err != nil {
		t.Fatalf("read migration version: %v", err)
	}
	if got != want {
		t.Errorf("migration version = %d, want %d", got, want)
	}
}

func assertMarketplaceSchema(t *testing.T, ctx context.Context, connection *sql.DB, wantPresent bool) {
	t.Helper()

	for _, relation := range []string{
		"account.profiles",
		`auth."user"`,
		"auth.session",
		"auth.account",
		"auth.verification",
		"auth.jwks",
		`auth."rateLimit"`,
		"catalog.products",
		"catalog.product_regions",
		"catalog.product_genres",
		"catalog.product_images",
		"catalog.products_active_search_text_trgm_idx",
		"catalog.sellers",
		"catalog.offers",
		"catalog.keys",
		"cart.carts",
		"cart.items",
		"cart.guest_merges",
		"checkout.attempts",
		"orders.orders",
		"orders.items",
		"checkout.stripe_events",
		"checkout.fake_intents",
		"checkout.delivery_outbox",
		"orders.key_reveal_audit",
		"home.banners",
		"home.bestseller_sales",
		"home.home_blocks",
		"home.new_releases",
		"home.sections",
		"home.section_products",
	} {
		var present bool
		err := connection.QueryRowContext(ctx, "SELECT to_regclass($1) IS NOT NULL", relation).Scan(&present)
		if err != nil {
			t.Fatalf("check relation %s: %v", relation, err)
		}
		if present != wantPresent {
			t.Errorf("relation %s present = %t, want %t", relation, present, wantPresent)
		}
	}

	if !wantPresent {
		var schemas int
		err := connection.QueryRowContext(ctx, `
			SELECT count(*) FROM pg_namespace
			WHERE nspname IN ('account', 'auth', 'catalog', 'cart', 'checkout', 'orders', 'home')
		`).Scan(&schemas)
		if err != nil {
			t.Fatalf("check application schemas after rollback: %v", err)
		}
		if schemas != 0 {
			t.Errorf("application schemas after rollback = %d, want 0", schemas)
		}
	}

	var extensions int
	err := connection.QueryRowContext(ctx, `
		SELECT count(*) FROM pg_extension WHERE extname IN ('pg_trgm', 'unaccent', 'citext')
	`).Scan(&extensions)
	if err != nil {
		t.Fatalf("check PostgreSQL extensions: %v", err)
	}
	if extensions != 3 {
		t.Errorf("installed marketplace extensions = %d, want 3", extensions)
	}
}

func assertMarketplaceConstraints(t *testing.T, ctx context.Context, connection *sql.DB) {
	t.Helper()

	if _, err := connection.ExecContext(ctx, `
		INSERT INTO catalog.products (slug, name, platform, region)
		VALUES ('test-product', 'Test Product', 'Steam', 'Global');
		INSERT INTO catalog.sellers (slug, name) VALUES ('test-seller', 'Test Seller');
		INSERT INTO catalog.offers (product_id, seller_id, price_cents)
		SELECT products.id, sellers.id, 1099 FROM catalog.products CROSS JOIN catalog.sellers;
		INSERT INTO account.profiles (display_name) VALUES ('Test Buyer');
		INSERT INTO cart.carts (guest_token_hash) VALUES (decode(repeat('11', 32), 'hex'));
	`); err != nil {
		t.Fatalf("insert marketplace constraint fixtures: %v", err)
	}

	_, err := connection.ExecContext(ctx, `
		INSERT INTO catalog.keys (offer_id, ciphertext, status)
		SELECT id, decode('01', 'hex'), 'reserved' FROM catalog.offers
	`)
	var postgresError *pgconn.PgError
	if !errors.As(err, &postgresError) || postgresError.ConstraintName != "keys_status_fields" {
		t.Errorf("key reservation without owner or deadline error = %v, want keys_status_fields violation", err)
	}

	_, err = connection.ExecContext(ctx, `
		INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key)
		SELECT carts.id, profiles.id, 'guest-checkout' FROM cart.carts CROSS JOIN account.profiles
	`)
	if !errors.As(err, &postgresError) || postgresError.Code != "23503" {
		t.Errorf("guest checkout error = %v, want foreign key violation", err)
	}
}

func assertAuthProfileLink(t *testing.T, ctx context.Context, connection *sql.DB) {
	t.Helper()

	var profileID string
	err := connection.QueryRowContext(ctx, `
		WITH auth_user AS (
			INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
			VALUES (gen_random_uuid(), 'Linked Buyer', 'linked@example.test', true, now(), now())
			RETURNING id
		)
		INSERT INTO account.profiles (auth_user_id)
		SELECT id FROM auth_user
		RETURNING id
	`).Scan(&profileID)
	if err != nil {
		t.Fatalf("insert linked profile: %v", err)
	}

	_, err = connection.ExecContext(ctx, `
		INSERT INTO account.profiles (auth_user_id)
		SELECT auth_user_id FROM account.profiles WHERE id = $1
	`, profileID)
	var postgresError *pgconn.PgError
	if !errors.As(err, &postgresError) || postgresError.Code != "23505" {
		t.Fatalf("duplicate profile for auth user = %v, want unique violation", err)
	}

	if _, err := connection.ExecContext(ctx, `
		DELETE FROM auth."user" WHERE email = 'linked@example.test'
	`); err != nil {
		t.Fatalf("delete auth identity: %v", err)
	}
	var unlinked bool
	if err := connection.QueryRowContext(ctx, `
		SELECT auth_user_id IS NULL FROM account.profiles WHERE id = $1
	`, profileID).Scan(&unlinked); err != nil || !unlinked {
		t.Fatalf("profile after auth identity deletion = %t, %v; want an unlinked profile", unlinked, err)
	}
}
