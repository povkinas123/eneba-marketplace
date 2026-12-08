//go:build integration

package integration

import (
	"errors"
	"testing"

	"eneba.local/monorepo/apps/api/internal/platform/payments"
	"github.com/google/uuid"
)

func TestFakePaymentSurvivesProviderRestart(t *testing.T) {
	fixtures := newOrderFixtures(t)
	_, profileID := fixtures.shopper(t, "durable-fake-payment")
	ctx := t.Context()
	var attemptID uuid.UUID
	err := fixtures.pool.QueryRow(ctx, `
WITH new_cart AS (
    INSERT INTO cart.carts (profile_id)
    VALUES ($1) RETURNING id
)
INSERT INTO checkout.attempts (cart_id, profile_id, idempotency_key)
SELECT id, $1, 'fixture-attempt' FROM new_cart
RETURNING id`, profileID).Scan(&attemptID)
	if err != nil {
		t.Fatal(err)
	}
	request := payments.IntentRequest{
		AttemptID: attemptID.String(), Amount: 499, Currency: payments.EUR,
		IdempotencyKey: "create-" + attemptID.String(),
	}

	before := payments.NewPersistentFake(fixtures.pool)
	created, err := before.CreateIntent(ctx, request)
	if err != nil || created.Status != payments.RequiresPaymentMethod {
		t.Fatalf("create = %+v, %v", created, err)
	}
	decline, err := before.Confirm(ctx, created.ID, payments.FakeDeclined)
	if err != nil || decline.Type != payments.EventPaymentFailed {
		t.Fatalf("decline = %+v, %v", decline, err)
	}

	afterDecline := payments.NewPersistentFake(fixtures.pool)
	same, err := afterDecline.CreateIntent(ctx, request)
	if err != nil || same != created {
		t.Fatalf("retry create after restart = %+v, %v", same, err)
	}
	succeeded, err := afterDecline.Confirm(ctx, created.ID, payments.FakeSucceeded)
	if err != nil || succeeded.Type != payments.EventSucceeded || succeeded.ID == decline.ID {
		t.Fatalf("retry confirm after restart = %+v, %v", succeeded, err)
	}

	afterSuccess := payments.NewPersistentFake(fixtures.pool)
	paid, err := afterSuccess.GetIntent(ctx, created.ID)
	if err != nil || paid.Status != payments.Succeeded || paid.AmountReceived != request.Amount {
		t.Fatalf("paid state after restart = %+v, %v", paid, err)
	}
	replay, err := afterSuccess.Confirm(ctx, created.ID, payments.FakeSucceeded)
	if err != nil || replay != succeeded {
		t.Fatalf("success replay after restart = %+v, %v", replay, err)
	}
	if _, err := afterSuccess.CancelIntent(ctx, created.ID, "cancel-fixture"); !errors.Is(err, payments.ErrIntentNotCancelable) {
		t.Fatalf("cancel paid intent after restart = %v", err)
	}
}
