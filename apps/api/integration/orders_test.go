//go:build integration

package integration

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/account"
	"eneba.local/monorepo/apps/api/internal/features/orders"
	"eneba.local/monorepo/apps/api/internal/httpapi"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const integrationOrderCode = "DEMO-INTEGRATION-ONLY"

type orderFixtures struct {
	pool   *pgxpool.Pool
	cipher *keycipher.Cipher
	offer  uuid.UUID
}

type purchaseFixture struct {
	id   uuid.UUID
	item uuid.UUID
	keys []uuid.UUID
}

func newOrderFixtures(t *testing.T) orderFixtures {
	t.Helper()
	ctx := t.Context()
	config := startPostgres(t, ctx)
	_, provider := newMigrationProvider(t, config)
	migrateUp(t, ctx, provider)
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	cipher, err := keycipher.New(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	var offer uuid.UUID
	err = pool.QueryRow(ctx, `
		WITH product AS (
			INSERT INTO catalog.products (slug, name, platform, region)
			VALUES ('account-test-product', 'Current Catalog Name', 'PC', 'Global') RETURNING id
		), seller AS (
			INSERT INTO catalog.sellers (slug, name)
			VALUES ('account-test-seller', 'Current Seller Name') RETURNING id
		)
		INSERT INTO catalog.offers (product_id, seller_id, price_cents)
		SELECT product.id, seller.id, 999 FROM product CROSS JOIN seller
		RETURNING id
	`).Scan(&offer)
	if err != nil {
		t.Fatal(err)
	}
	return orderFixtures{pool: pool, cipher: cipher, offer: offer}
}

func (f orderFixtures) shopper(t *testing.T, name string) (uuid.UUID, uuid.UUID) {
	t.Helper()
	var authID, profileID uuid.UUID
	err := f.pool.QueryRow(t.Context(), `
		WITH shopper AS (
			INSERT INTO auth."user" (name, email, "emailVerified")
			VALUES ($1, $1 || '@example.test', true) RETURNING id
		)
		INSERT INTO account.profiles (auth_user_id)
		SELECT id FROM shopper RETURNING auth_user_id, id
	`, name).Scan(&authID, &profileID)
	if err != nil {
		t.Fatal(err)
	}
	return authID, profileID
}

func (f orderFixtures) order(t *testing.T, owner uuid.UUID, status orders.Status, quantity, keys int, createdAt time.Time) purchaseFixture {
	t.Helper()
	ctx := t.Context()
	result := purchaseFixture{id: uuid.New()}
	err := pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			WITH owned_cart AS (
				INSERT INTO cart.carts (profile_id, status)
				VALUES ($1, 'checked_out') RETURNING id, profile_id
			), attempt AS (
				INSERT INTO checkout.attempts (cart_id, profile_id, status, idempotency_key)
				SELECT id, profile_id, 'completed', 'orders-integration' FROM owned_cart RETURNING id
			)
			INSERT INTO orders.orders (id, checkout_attempt_id, status, total_cents, created_at)
			SELECT $2, id, $3, $4, $5 FROM attempt
		`, owner, result.id, status, quantity*699, createdAt)
		if err != nil || quantity == 0 {
			return err
		}
		result.item = uuid.New()
		_, err = tx.Exec(ctx, `
			INSERT INTO orders.items (id, order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
			VALUES ($1, $2, $3, 'Original Product', 'Original Seller', $4, 699)
		`, result.item, result.id, f.offer, quantity)
		if err != nil {
			return err
		}
		for range keys {
			id := uuid.New()
			encrypted, err := f.cipher.Seal(id, integrationOrderCode)
			if err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `
				INSERT INTO catalog.keys (id, offer_id, ciphertext, status, order_item_id)
				VALUES ($1, $2, $3, 'sold', $4)
			`, id, f.offer, encrypted, result.item)
			if err != nil {
				return err
			}
			result.keys = append(result.keys, id)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func TestOrderStore(t *testing.T) {
	f := newOrderFixtures(t)
	authID, profile := f.shopper(t, "buyer-one")
	otherAuthID, otherProfile := f.shopper(t, "buyer-two")
	store := orders.NewStore(f.pool, f.cipher)

	t.Run("owner scoped HTTP history and reveal", func(t *testing.T) {
		start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
		cancelled := f.order(t, profile, orders.Cancelled, 1, 0, start)
		// Inconsistent historical inventory must never be exposed before fulfillment.
		placed := f.order(t, profile, orders.Placed, 1, 1, start.Add(time.Hour))
		fulfilled := f.order(t, profile, orders.Fulfilled, 2, 2, start.Add(2*time.Hour))
		foreign := f.order(t, otherProfile, orders.Fulfilled, 1, 1, start.Add(3*time.Hour))
		router, _ := httpapi.New(nil, nil, nil, nil, store, httpapi.Authentication{
			VerifyToken: func(_ context.Context, token string) (uuid.UUID, error) {
				return uuid.Parse(token)
			},
			ResolveProfile: account.NewStore(f.pool).ResolveProfile,
		})

		request := func(method, path string, user uuid.UUID, status int) *httptest.ResponseRecorder {
			t.Helper()
			req := httptest.NewRequest(method, path, nil)
			if user != uuid.Nil {
				req.Header.Set("Authorization", "Bearer "+user.String())
			}
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if rec.Code != status || rec.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("HTTP %s %s returned %d and cache %q, want %d no-store", method, path, rec.Code, rec.Header().Get("Cache-Control"), status)
			}
			return rec
		}
		orderPath := func(id uuid.UUID) string { return "/v1/me/orders/" + id.String() }
		revealPath := func(id uuid.UUID) string { return "/v1/me/keys/" + id.String() + "/reveal" }
		request(http.MethodGet, "/v1/me/orders", uuid.Nil, http.StatusUnauthorized)
		missing := request(http.MethodGet, orderPath(uuid.New()), authID, http.StatusNotFound)
		denied := request(http.MethodGet, orderPath(fulfilled.id), otherAuthID, http.StatusNotFound)
		if missing.Body.String() != denied.Body.String() {
			t.Fatal("foreign order exposed its existence")
		}

		history := request(http.MethodGet, "/v1/me/orders?page=1&page_size=2", authID, http.StatusOK)
		var historyPage httpapi.OrderPage
		readOrderJSON(t, history, &historyPage)
		if historyPage.Total != 3 || historyPage.Page != 1 || historyPage.PageSize != 2 || len(historyPage.Orders) != 2 ||
			historyPage.Orders[0].ID != fulfilled.id.String() || historyPage.Orders[1].ID != placed.id.String() {
			t.Fatalf("unexpected owner history: %+v", historyPage)
		}
		readOrderJSON(t, request(http.MethodGet, "/v1/me/orders?page=2&page_size=2", authID, http.StatusOK), &historyPage)
		if len(historyPage.Orders) != 1 || historyPage.Orders[0].ID != cancelled.id.String() || historyPage.Total != 3 {
			t.Fatalf("unexpected owner history after paging: %+v", historyPage)
		}
		empty := request(http.MethodGet, "/v1/me/orders?page=100", authID, http.StatusOK)
		readOrderJSON(t, empty, &historyPage)
		if historyPage.Orders == nil || len(historyPage.Orders) != 0 || historyPage.Total != 3 {
			t.Fatalf("unexpected empty owner history page: %+v", historyPage)
		}

		var detail httpapi.OrderDetail
		detailResponse := request(http.MethodGet, orderPath(fulfilled.id), authID, http.StatusOK)
		readOrderJSON(t, detailResponse, &detail)
		if detail.Status != orders.Fulfilled || detail.TotalCents != 1398 || len(detail.Items) != 1 ||
			detail.Items[0].ProductName != "Original Product" || detail.Items[0].SellerName != "Original Seller" ||
			detail.Items[0].Quantity != 2 || detail.Items[0].UnitPriceCents != 699 || len(detail.Items[0].Keys) != 2 {
			t.Fatalf("fulfilled detail lost purchase-time snapshot: %+v", detail)
		}
		readOrderJSON(t, request(http.MethodGet, orderPath(placed.id), authID, http.StatusOK), &detail)
		if len(detail.Items) != 1 || detail.Items[0].Keys == nil || len(detail.Items[0].Keys) != 0 {
			t.Fatal("placed order exposed key metadata")
		}

		var keysPage httpapi.PurchasedKeyPage
		keysResponse := request(http.MethodGet, "/v1/me/keys", authID, http.StatusOK)
		readOrderJSON(t, keysResponse, &keysPage)
		if keysPage.Total != 2 || len(keysPage.Keys) != 2 || keysPage.Keys[0].OrderID != fulfilled.id.String() ||
			keysPage.Keys[0].OrderItemID != fulfilled.item.String() || keysPage.Keys[1].OrderID != fulfilled.id.String() {
			t.Fatalf("key history included non-fulfilled or unowned data: %+v", keysPage)
		}
		for _, response := range []*httptest.ResponseRecorder{detailResponse, keysResponse} {
			if body := response.Body.String(); strings.Contains(body, integrationOrderCode) ||
				strings.Contains(body, `"code"`) || strings.Contains(body, `"ciphertext"`) {
				t.Fatal("purchase metadata leaked key material")
			}
		}

		missing = request(http.MethodPost, revealPath(uuid.New()), authID, http.StatusNotFound)
		denied = request(http.MethodPost, revealPath(foreign.keys[0]), authID, http.StatusNotFound)
		unfulfilled := request(http.MethodPost, revealPath(placed.keys[0]), authID, http.StatusNotFound)
		if missing.Body.String() != denied.Body.String() || missing.Body.String() != unfulfilled.Body.String() {
			t.Fatal("foreign or unfulfilled key exposed its existence")
		}
		keyID := fulfilled.keys[0]
		for range 2 {
			var revealed struct{ Code string }
			readOrderJSON(t, request(http.MethodPost, revealPath(keyID), authID, http.StatusOK), &revealed)
			if revealed.Code != integrationOrderCode {
				t.Fatal("owned key was not correctly revealed")
			}
		}
		assertRevealCount(t, f.pool, 2)
		var matched int
		if err := f.pool.QueryRow(t.Context(), `
			SELECT count(*) FROM orders.key_reveal_audit
			WHERE profile_id = $1 AND order_id = $2 AND key_id = $3 AND revealed_at IS NOT NULL
		`, profile, fulfilled.id, keyID).Scan(&matched); err != nil || matched != 2 {
			t.Fatalf("audit metadata count = %d, error = %v", matched, err)
		}

		if _, err := f.pool.Exec(t.Context(), `
			UPDATE catalog.keys SET ciphertext = decode(repeat('00', 32), 'hex') WHERE id = $1
		`, fulfilled.keys[1]); err != nil {
			t.Fatal(err)
		}
		unavailable := request(http.MethodPost, revealPath(fulfilled.keys[1]), authID, http.StatusServiceUnavailable)
		if strings.Contains(unavailable.Body.String(), integrationOrderCode) {
			t.Fatal("failed decryption leaked key material")
		}

		if _, err := f.pool.Exec(t.Context(), `
			ALTER TABLE orders.key_reveal_audit ADD CONSTRAINT reject_new_audits CHECK (false) NOT VALID
		`); err != nil {
			t.Fatal(err)
		}
		auditFailure := request(http.MethodPost, revealPath(keyID), authID, http.StatusServiceUnavailable)
		if strings.Contains(auditFailure.Body.String(), integrationOrderCode) {
			t.Fatal("failed audit leaked key material")
		}
		assertRevealCount(t, f.pool, 2)
	})

	t.Run("guarded order transitions persist", func(t *testing.T) {
		ctx := t.Context()
		now := time.Now()
		ready := f.order(t, profile, orders.Placed, 2, 2, now)
		cancel := f.order(t, profile, orders.Placed, 1, 0, now)
		short := f.order(t, profile, orders.Placed, 2, 1, now)
		excess := f.order(t, profile, orders.Placed, 1, 2, now)
		empty := f.order(t, profile, orders.Placed, 0, 0, now)

		for _, fixture := range []purchaseFixture{short, excess, empty} {
			err := pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
				return store.MarkFulfilled(ctx, tx, fixture.id)
			})
			if !errors.Is(err, orders.ErrIncompleteKeys) {
				t.Fatalf("incomplete allocation returned %v", err)
			}
		}
		err := pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
			return store.CancelPlaced(ctx, tx, short.id)
		})
		if !errors.Is(err, orders.ErrOrderHasSoldKeys) {
			t.Fatalf("cancelling sold keys returned %v", err)
		}

		err = pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
			return store.CancelPlaced(ctx, tx, cancel.id)
		})
		if err != nil {
			t.Fatal(err)
		}
		err = pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
			return store.MarkFulfilled(ctx, tx, cancel.id)
		})
		if !errors.Is(err, orders.ErrInvalidTransition) {
			t.Fatalf("fulfilling a cancelled order returned %v", err)
		}

		start := make(chan struct{})
		outcomes := make(chan error, 2)
		var workers sync.WaitGroup
		for range 2 {
			workers.Go(func() {
				<-start
				outcomes <- pgx.BeginFunc(ctx, f.pool, func(tx pgx.Tx) error {
					return store.MarkFulfilled(ctx, tx, ready.id)
				})
			})
		}
		close(start)
		workers.Wait()
		close(outcomes)
		var wins, conflicts int
		for err := range outcomes {
			switch {
			case err == nil:
				wins++
			case errors.Is(err, orders.ErrInvalidTransition):
				conflicts++
			default:
				t.Fatal(err)
			}
		}
		if wins != 1 || conflicts != 1 {
			t.Fatalf("concurrent fulfillment wins = %d, conflicts = %d", wins, conflicts)
		}
		for _, test := range []struct {
			fixture purchaseFixture
			want    orders.Status
		}{{ready, orders.Fulfilled}, {cancel, orders.Cancelled}, {short, orders.Placed}, {excess, orders.Placed}, {empty, orders.Placed}} {
			detail, err := store.GetOrder(ctx, profile, test.fixture.id)
			if err != nil || detail.Status != test.want {
				t.Fatalf("persisted status = %q, %v, want %q", detail.Status, err, test.want)
			}
		}
	})
}

func readOrderJSON(t *testing.T, response *httptest.ResponseRecorder, value any) {
	t.Helper()
	if err := json.Unmarshal(response.Body.Bytes(), value); err != nil {
		t.Fatalf("parse account response: %v", err)
	}
}

func assertRevealCount(t *testing.T, pool *pgxpool.Pool, want int) {
	t.Helper()
	var count int
	err := pool.QueryRow(t.Context(), "SELECT count(*) FROM orders.key_reveal_audit").Scan(&count)
	if err != nil || count != want {
		t.Fatalf("key reveal audit count = %d, %v, want %d", count, err, want)
	}
}
