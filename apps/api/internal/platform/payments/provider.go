// Package payments isolates checkout from provider-specific payment APIs.
package payments

import (
	"context"
	"errors"
)

const (
	FakeName   = "fake"
	StripeName = "stripe"

	EUR       = "eur"
	MinAmount = 50
	MaxAmount = 99_999_999
)

type Status string

const (
	RequiresPaymentMethod Status = "requires_payment_method"
	RequiresConfirmation  Status = "requires_confirmation"
	RequiresAction        Status = "requires_action"
	Processing            Status = "processing"
	RequiresCapture       Status = "requires_capture"
	Succeeded             Status = "succeeded"
	Canceled              Status = "canceled"
)

const (
	EventSucceeded     = "payment_intent.succeeded"
	EventPaymentFailed = "payment_intent.payment_failed"
	EventCanceled      = "payment_intent.canceled"
)

var (
	ErrIntentNotFound       = errors.New("payment intent not found")
	ErrIntentNotCancelable  = errors.New("payment intent is not cancelable")
	ErrIntentNotConfirmable = errors.New("payment intent is not confirmable")
	ErrInvalidIntentRequest = errors.New("invalid payment intent request")
	ErrProviderUnavailable  = errors.New("payment provider unavailable")
)

type IntentRequest struct {
	AttemptID      string
	Amount         int64
	Currency       string
	IdempotencyKey string
}

type Intent struct {
	ID             string
	AttemptID      string
	ClientSecret   string
	Currency       string
	Amount         int64
	AmountReceived int64
	Status         Status
}

// Event identifies a signed notification. The processor retrieves the current
// intent before making fulfillment decisions because webhook delivery can reorder.
type Event struct {
	ID       string
	Type     string
	IntentID string
}

type PaymentProvider interface {
	Name() string
	CreateIntent(context.Context, IntentRequest) (Intent, error)
	GetIntent(context.Context, string) (Intent, error)
	CancelIntent(context.Context, string, string) (Intent, error)
}

func validRequest(request IntentRequest) bool {
	return request.AttemptID != "" && request.IdempotencyKey != "" &&
		request.Currency == EUR && request.Amount >= MinAmount && request.Amount <= MaxAmount
}
