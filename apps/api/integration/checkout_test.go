//go:build integration

package integration

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/cart"
	"eneba.local/monorepo/apps/api/internal/features/checkout"
	"eneba.local/monorepo/apps/api/internal/features/orders"
	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"eneba.local/monorepo/apps/api/internal/platform/payments"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCheckoutInventoryAndSettlement(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()
	config := startPostgres(t, ctx)
	_, migration := newMigrationProvider(t, config)
	migrateUp(t, ctx, migration)
	pool, err := db.Open(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	cipher, err := keycipher.New(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	if err != nil {
		t.Fatal(err)
	}
	ordersStore := orders.NewStore(pool, cipher)
	fake := payments.NewFake()
	transitions := checkout.Transitions{MarkFulfilled: ordersStore.MarkFulfilled, CancelPlaced: ordersStore.CancelPlaced}
	store := checkout.NewStore(pool, fake, cipher, transitions, nil)
	offerID, keyID := checkoutInventory(t, ctx, pool, cipher)
	firstOwner := checkoutOwner(t, ctx, pool, "first", offerID)
	secondOwner := checkoutOwner(t, ctx, pool, "second", offerID)
	selection := []checkout.Entry{{OfferID: offerID, Quantity: 1, UnitPriceCents: 599}}

	if _, err := store.Start(ctx, firstOwner, uuid.New(), []checkout.Entry{{OfferID: offerID, Quantity: 1, UnitPriceCents: 598}}); !errors.Is(err, checkout.ErrChanged) {
		t.Fatalf("stale checkout price returned %v", err)
	}

	type outcome struct {
		owner, idempotencyKey uuid.UUID
		start                 checkout.StartResult
		err                   error
	}
	begin := make(chan struct{})
	results := make(chan outcome, 2)
	for _, owner := range []uuid.UUID{firstOwner, secondOwner} {
		go func(owner uuid.UUID) {
			<-begin
			idempotencyKey := uuid.New()
			start, err := store.Start(ctx, owner, idempotencyKey, selection)
			results <- outcome{owner: owner, idempotencyKey: idempotencyKey, start: start, err: err}
		}(owner)
	}
	close(begin)
	first, second := <-results, <-results
	if first.err != nil {
		first, second = second, first
	}
	if first.err != nil || !errors.Is(second.err, checkout.ErrStock) {
		t.Fatalf("last key should allow one checkout, errors were %v and %v", first.err, second.err)
	}
	if _, err := cart.NewStore(pool).RemoveItem(ctx, first.owner, offerID); !errors.Is(err, cart.ErrCheckoutPending) {
		t.Fatalf("pending checkout allowed cart mutation, returned %v", err)
	}
	if _, err := store.Status(ctx, second.owner, first.start.AttemptID); !errors.Is(err, checkout.ErrNotFound) {
		t.Fatalf("foreign checkout status returned %v", err)
	}
	replay, err := store.Start(ctx, first.owner, first.idempotencyKey, selection)
	if err != nil || replay.AttemptID != first.start.AttemptID {
		t.Fatalf("start replay should reuse attempt, error %v", err)
	}
	if _, err := store.Start(ctx, first.owner, uuid.New(), selection); !errors.Is(err, checkout.ErrPending) {
		t.Fatalf("new idempotency key replaced held checkout: %v", err)
	}
	replay, err = store.Start(ctx, first.owner, first.start.AttemptID, selection)
	if err != nil || replay.AttemptID != first.start.AttemptID {
		t.Fatalf("reload should resume by attempt ID, error %v", err)
	}

	declined, err := store.FakeConfirm(ctx, first.owner, first.start.AttemptID, payments.FakeDeclined)
	if err != nil || declined.State != checkout.Pending || !declined.Declined {
		t.Fatalf("decline should keep the checkout pending, status %v error %v", declined.State, err)
	}
	current, err := store.Current(ctx, first.owner)
	if err != nil || current.Attempt == nil || !current.Attempt.Declined || current.Unavailable || current.TotalCents != 599 {
		t.Fatalf("resume did not use held pricing, error %v", err)
	}

	var intentID string
	if err := pool.QueryRow(ctx, "SELECT payment_intent_id FROM checkout.attempts WHERE id = $1", first.start.AttemptID).Scan(&intentID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE checkout.attempts SET reservation_expires_at = now() - interval '1 second' WHERE id = $1", first.start.AttemptID); err != nil {
		t.Fatal(err)
	}
	event, err := fake.Confirm(ctx, intentID, payments.FakeSucceeded)
	if err != nil {
		t.Fatal(err)
	}
	status, err := store.Cancel(ctx, first.owner, first.start.AttemptID)
	if err != nil || status.State != checkout.Completed {
		t.Fatalf("paid intent must win expiry arbitration, status %v error %v", status.State, err)
	}
	for i := 0; i < 2; i++ {
		if err := store.ProcessEvent(ctx, event); err != nil {
			t.Fatalf("process repeated event: %v", err)
		}
	}
	delayedFailure := payments.Event{ID: "different-delayed-decline", Type: payments.EventPaymentFailed, IntentID: intentID}
	if err := store.ProcessEvent(ctx, delayedFailure); err != nil {
		t.Fatalf("process stale decline: %v", err)
	}
	status, err = store.Status(ctx, first.owner, first.start.AttemptID)
	if err != nil || status.State != checkout.Completed {
		t.Fatalf("delayed decline changed completed order, status %v error %v", status.State, err)
	}
	code, err := ordersStore.RevealKey(ctx, first.owner, keyID)
	if err != nil || code != checkoutFixtureCode {
		t.Fatalf("owned sold key did not reveal, error %v", err)
	}

	var eventCount, deliveryCount, soldCount int
	if err := pool.QueryRow(ctx, `
		SELECT
			(SELECT count(*) FROM checkout.stripe_events WHERE event_id = $1),
			(SELECT count(*) FROM checkout.delivery_outbox WHERE order_id = $2),
			(SELECT count(*) FROM catalog.keys WHERE id = $3 AND status = 'sold')
	`, event.ID, first.start.OrderID, keyID).Scan(&eventCount, &deliveryCount, &soldCount); err != nil {
		t.Fatal(err)
	}
	if eventCount != 1 || deliveryCount != 1 || soldCount != 1 {
		t.Fatalf("want one event, delivery and sold key, got %d %d %d", eventCount, deliveryCount, soldCount)
	}
	if selection, err := cart.NewStore(pool).Selections(ctx, first.owner); err != nil || len(selection) != 0 {
		t.Fatalf("paid cart remains active, error %v", err)
	}

	t.Run("concurrent verified event replays fulfill once before the browser returns", func(t *testing.T) {
		offerID, keyID := checkoutInventory(t, ctx, pool, cipher)
		owner := checkoutOwner(t, ctx, pool, "webhook", offerID)
		selection := []checkout.Entry{{OfferID: offerID, Quantity: 1, UnitPriceCents: 599}}
		start, err := store.Start(ctx, owner, uuid.New(), selection)
		if err != nil {
			t.Fatal(err)
		}
		var intentID string
		if err := pool.QueryRow(ctx, "SELECT payment_intent_id FROM checkout.attempts WHERE id = $1", start.AttemptID).Scan(&intentID); err != nil {
			t.Fatal(err)
		}
		event, err := fake.Confirm(ctx, intentID, payments.FakeSucceeded)
		if err != nil {
			t.Fatal(err)
		}
		replayed := make(chan error, 2)
		for range 2 {
			go func() { replayed <- store.ProcessEvent(ctx, event) }()
		}
		for range 2 {
			if err := <-replayed; err != nil {
				t.Fatal(err)
			}
		}
		status, err := store.Status(ctx, owner, start.AttemptID)
		if err != nil || status.State != checkout.Completed {
			t.Fatalf("checkout was unfinished after webhook delivery: %v / %v", status.State, err)
		}
		var effects int
		if err := pool.QueryRow(ctx, `
			SELECT
				(SELECT count(*) FROM checkout.stripe_events WHERE event_id = $1) +
				(SELECT count(*) FROM checkout.delivery_outbox WHERE order_id = $2) +
				(SELECT count(*) FROM catalog.keys WHERE id = $3 AND status = 'sold')
		`, event.ID, start.OrderID, keyID).Scan(&effects); err != nil {
			t.Fatal(err)
		}
		if effects != 3 {
			t.Fatalf("want one audit event, email and sale, got %d total effects", effects)
		}
	})

	t.Run("persistent fake resumes across API instances and cancels safely", func(t *testing.T) {
		offerID, _ := checkoutInventory(t, ctx, pool, cipher)
		owner := checkoutOwner(t, ctx, pool, "restart", offerID)
		initial := checkout.NewStore(pool, payments.NewPersistentFake(pool), cipher, transitions, nil)
		resumed := checkout.NewStore(pool, payments.NewPersistentFake(pool), cipher, transitions, nil)
		selection := []checkout.Entry{{OfferID: offerID, Quantity: 1, UnitPriceCents: 599}}
		start, err := initial.Start(ctx, owner, uuid.New(), selection)
		if err != nil {
			t.Fatal(err)
		}
		status, err := resumed.Cancel(ctx, owner, start.AttemptID)
		if err != nil || status.State != checkout.Cancelled {
			t.Fatalf("persistent intent was not canceled after provider restart, status %v error %v", status.State, err)
		}
		if _, err := cart.NewStore(pool).RemoveItem(ctx, owner, offerID); err != nil {
			t.Fatal(err)
		}
	})
}

const checkoutFixtureCode = "CHECKOUT-TEST-TOKEN"

func checkoutInventory(t *testing.T, ctx context.Context, pool *pgxpool.Pool, cipher *keycipher.Cipher) (uuid.UUID, uuid.UUID) {
	t.Helper()
	productID, sellerID, offerID, keyID := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	productSlug := "checkout-product-" + productID.String()
	sellerSlug := "checkout-seller-" + sellerID.String()
	encrypted, err := cipher.Seal(keyID, checkoutFixtureCode)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `
		WITH product AS (
			INSERT INTO catalog.products (id, slug, name, platform, region)
			VALUES ($1, $2, 'Checkout test product', 'Steam', 'Global') RETURNING id
		), seller AS (
			INSERT INTO catalog.sellers (id, slug, name) VALUES ($3, $4, 'Checkout test seller') RETURNING id
		), offer AS (
			INSERT INTO catalog.offers (id, product_id, seller_id, price_cents)
			SELECT $5, product.id, seller.id, 599 FROM product CROSS JOIN seller RETURNING id
		)
		INSERT INTO catalog.keys (id, offer_id, ciphertext) SELECT $6, offer.id, $7 FROM offer
	`, productID, productSlug, sellerID, sellerSlug, offerID, keyID, encrypted)
	if err != nil {
		t.Fatal(err)
	}
	return offerID, keyID
}

func checkoutOwner(t *testing.T, ctx context.Context, pool *pgxpool.Pool, name string, offerID uuid.UUID) uuid.UUID {
	t.Helper()
	userID, profileID := uuid.New(), uuid.New()
	email := strings.ToLower(name) + "@checkout.example.test"
	_, err := pool.Exec(ctx, `
		WITH buyer AS (
			INSERT INTO auth."user" (id, name, email, "emailVerified")
			VALUES ($1, $2, $3, true) RETURNING id
		), profile AS (
			INSERT INTO account.profiles (id, auth_user_id)
			SELECT $4, buyer.id FROM buyer RETURNING id
		), active_cart AS (
			INSERT INTO cart.carts (profile_id)
			SELECT id FROM profile RETURNING id
		)
		INSERT INTO cart.items (cart_id, offer_id, quantity) SELECT id, $5, 1 FROM active_cart
	`, userID, name, email, profileID, offerID)
	if err != nil {
		t.Fatal(err)
	}
	return profileID
}
