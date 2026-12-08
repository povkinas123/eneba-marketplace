package payments

import (
	"errors"
	"testing"
)

func TestFakeRetryAndSettlement(t *testing.T) {
	ctx := t.Context()
	provider := NewFake()
	request := IntentRequest{AttemptID: "attempt", Amount: 499, Currency: EUR, IdempotencyKey: "create-attempt"}
	first, err := provider.CreateIntent(ctx, request)
	if err != nil || first.Status != RequiresPaymentMethod || first.ClientSecret != "" {
		t.Fatalf("create = %+v, %v", first, err)
	}

	same, err := provider.CreateIntent(ctx, request)
	if err != nil || same != first {
		t.Fatalf("repeat create = %+v, %v", same, err)
	}
	changed := request
	changed.Amount++
	if _, err := provider.CreateIntent(ctx, changed); !errors.Is(err, ErrInvalidIntentRequest) {
		t.Fatalf("reuse with changed request = %v", err)
	}

	decline, err := provider.Confirm(ctx, first.ID, FakeDeclined)
	if err != nil || decline.Type != EventPaymentFailed {
		t.Fatalf("decline = %+v, %v", decline, err)
	}
	success, err := provider.Confirm(ctx, first.ID, FakeSucceeded)
	if err != nil || success.Type != EventSucceeded || success.ID == decline.ID {
		t.Fatalf("successful retry = %+v, %v", success, err)
	}
	replay, err := provider.Confirm(ctx, first.ID, FakeSucceeded)
	if err != nil || replay != success {
		t.Fatalf("confirmation replay = %+v, %v", replay, err)
	}
	intent, err := provider.GetIntent(ctx, first.ID)
	if err != nil || intent.Status != Succeeded || intent.AmountReceived != request.Amount {
		t.Fatalf("settled state = %+v, %v", intent, err)
	}
	if _, err := provider.CancelIntent(ctx, first.ID, "cancel-attempt"); !errors.Is(err, ErrIntentNotCancelable) {
		t.Fatalf("cancel paid intent = %v", err)
	}
}

func TestFakeCancelBeforeConfirm(t *testing.T) {
	ctx := t.Context()
	provider := NewFake()
	request := IntentRequest{AttemptID: "attempt", Amount: 499, Currency: EUR, IdempotencyKey: "create-attempt"}
	intent, err := provider.CreateIntent(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	canceled, err := provider.CancelIntent(ctx, intent.ID, "cancel-attempt")
	if err != nil || canceled.Status != Canceled {
		t.Fatalf("cancel = %+v, %v", canceled, err)
	}
	if _, err := provider.Confirm(ctx, intent.ID, FakeSucceeded); !errors.Is(err, ErrIntentNotConfirmable) {
		t.Fatalf("confirm canceled intent = %v", err)
	}
}
