//go:build integration

package integration

import (
	"encoding/base64"
	"reflect"
	"slices"
	"testing"

	"eneba.local/monorepo/apps/api/internal/devdata/seed"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestAccountFixtures(t *testing.T) {
	ctx := t.Context()
	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)

	cipher, err := keycipher.New(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	const (
		owner      = "fixture-owner@example.test"
		second     = "fixture-second@example.test"
		unverified = "fixture-unverified@example.test"
	)
	for _, email := range []string{owner, second, unverified} {
		if _, err := pool.Exec(ctx, `
			INSERT INTO auth."user" (email, name, "emailVerified")
			VALUES ($1, 'Seed Shopper', $2)
		`, email, email != unverified); err != nil {
			t.Fatal(err)
		}
	}
	for _, email := range []string{unverified, "missing@example.test"} {
		if err := seed.ApplyAccount(ctx, pool, email, cipher); err == nil {
			t.Fatal("seed accepted a missing or unverified user")
		}
	}
	var orderCount int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM orders.orders").Scan(&orderCount); err != nil || orderCount != 0 {
		t.Fatalf("order count after rejecting users = %d, %v", orderCount, err)
	}

	existingProfile := uuid.New()
	if _, err := pool.Exec(ctx, `
		INSERT INTO account.profiles (id, auth_user_id)
		SELECT $1, id FROM auth."user" WHERE email = $2
	`, existingProfile, owner); err != nil {
		t.Fatal(err)
	}

	if err := seed.ApplyAccount(ctx, pool, " Fixture-Owner@Example.Test ", cipher); err != nil {
		t.Fatal(err)
	}
	oldKeys := accountFixtureKeys(t, pool, owner)
	if len(oldKeys) != 2 {
		t.Fatalf("seed created %d fulfilled keys, want 2", len(oldKeys))
	}
	var labels []string
	for _, key := range oldKeys {
		label, err := cipher.Open(key.id, key.ciphertext)
		if err != nil {
			t.Fatal("seeded key could not be decrypted")
		}
		labels = append(labels, label)
	}
	slices.Sort(labels)
	if !slices.Equal(labels, []string{"DEMO-KEY-ORBIT-001", "DEMO-KEY-ORBIT-002"}) {
		t.Fatal("seeded key values do not match the demo codes")
	}
	if err := seed.ApplyAccount(ctx, pool, owner, cipher); err != nil {
		t.Fatal(err)
	}
	if got := accountFixtureKeys(t, pool, owner); !reflect.DeepEqual(got, oldKeys) {
		t.Fatal("repeated seed replaced purchased keys")
	}

	if err := seed.ApplyAccount(ctx, pool, second, cipher); err != nil {
		t.Fatal(err)
	}
	for _, email := range []string{owner, second} {
		var got []string
		if err := pool.QueryRow(ctx, `
			SELECT array_agg(o.status ORDER BY o.status)
			FROM orders.orders o
			JOIN checkout.attempts a ON a.id = o.checkout_attempt_id
			JOIN account.profiles p ON p.id = a.profile_id
			JOIN auth."user" u ON u.id = p.auth_user_id
			WHERE u.email = $1 AND ($2 <> $1 OR p.id = $3)
		`, email, owner, existingProfile).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(got, []string{"cancelled", "fulfilled", "placed"}) {
			t.Fatalf("fixture order states = %v, want exactly one order in each state", got)
		}
	}
	if got := accountFixtureKeys(t, pool, second); len(got) != 2 || got[0].id == oldKeys[0].id || got[1].id == oldKeys[1].id {
		t.Fatal("fixture users must have distinct purchased keys")
	}
	var visibleInventory int
	if err := pool.QueryRow(ctx, `
		SELECT count(*)
		FROM catalog.keys k
		JOIN catalog.offers o ON o.id = k.offer_id
		JOIN catalog.products p ON p.id = o.product_id
		WHERE p.active OR o.active OR k.status <> 'sold'
	`).Scan(&visibleInventory); err != nil || visibleInventory != 0 {
		t.Fatalf("fixtures changed storefront inventory: %d rows, %v", visibleInventory, err)
	}
}

type accountSeedKey struct {
	id         uuid.UUID
	ciphertext []byte
}

func accountFixtureKeys(t *testing.T, pool *pgxpool.Pool, email string) []accountSeedKey {
	t.Helper()
	rows, err := pool.Query(t.Context(), `
		SELECT k.id, k.ciphertext
		FROM catalog.keys k
		JOIN orders.items i ON i.id = k.order_item_id
		JOIN orders.orders o ON o.id = i.order_id
		JOIN checkout.attempts a ON a.id = o.checkout_attempt_id
		JOIN account.profiles p ON p.id = a.profile_id
		JOIN auth."user" u ON u.id = p.auth_user_id
		WHERE u.email = $1 AND o.status = 'fulfilled' AND k.status = 'sold'
		ORDER BY k.id
	`, email)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()

	var keys []accountSeedKey
	for rows.Next() {
		var key accountSeedKey
		if err := rows.Scan(&key.id, &key.ciphertext); err != nil {
			t.Fatal(err)
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return keys
}
