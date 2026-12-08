package payments

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	stripeapi "github.com/stripe/stripe-go/v87"
)

const stripeAttemptMetadata = "checkout_attempt_id"

type Stripe struct {
	client        *stripeapi.Client
	webhookSecret string
}

func NewStripe(secretKey, webhookSecret string) (*Stripe, error) {
	if !hasCredentialPrefix(secretKey, "sk_test_") {
		return nil, errors.New("Stripe requires a sandbox secret key")
	}
	if !hasCredentialPrefix(webhookSecret, "whsec_") {
		return nil, errors.New("Stripe requires a webhook signing secret")
	}

	backends := stripeapi.NewBackendsWithConfig(&stripeapi.BackendConfig{
		HTTPClient: &http.Client{Timeout: 5 * time.Second},
		// Provider errors can contain payment objects and credentials.
		LeveledLogger:     &stripeapi.LeveledLogger{Level: stripeapi.LevelNull},
		MaxNetworkRetries: stripeapi.Int64(1),
	})
	return &Stripe{
		client:        stripeapi.NewClient(secretKey, stripeapi.WithBackends(backends)),
		webhookSecret: webhookSecret,
	}, nil
}

func hasCredentialPrefix(value, prefix string) bool {
	return strings.HasPrefix(value, prefix) && len(value) > len(prefix) &&
		!strings.ContainsAny(value, " \t\r\n")
}

func (*Stripe) Name() string {
	return StripeName
}

func (s *Stripe) CreateIntent(ctx context.Context, request IntentRequest) (Intent, error) {
	if !validRequest(request) {
		return Intent{}, ErrInvalidIntentRequest
	}
	params := &stripeapi.PaymentIntentCreateParams{
		Amount:                    stripeapi.Int64(request.Amount),
		Currency:                  stripeapi.String(request.Currency),
		CaptureMethod:             stripeapi.String("automatic"),
		AllowedPaymentMethodTypes: stripeapi.StringSlice([]string{"card"}),
		Metadata:                  map[string]string{stripeAttemptMetadata: request.AttemptID},
	}
	params.SetIdempotencyKey(request.IdempotencyKey)
	intent, err := s.client.V1PaymentIntents.Create(ctx, params)
	return normalizeStripeIntent(intent, err)
}

func (s *Stripe) GetIntent(ctx context.Context, id string) (Intent, error) {
	intent, err := s.client.V1PaymentIntents.Retrieve(ctx, id, nil)
	return normalizeStripeIntent(intent, err)
}

func (s *Stripe) CancelIntent(ctx context.Context, id, idempotencyKey string) (Intent, error) {
	if idempotencyKey == "" {
		return Intent{}, ErrInvalidIntentRequest
	}
	params := &stripeapi.PaymentIntentCancelParams{CancellationReason: stripeapi.String("abandoned")}
	params.SetIdempotencyKey(idempotencyKey)
	intent, err := s.client.V1PaymentIntents.Cancel(ctx, id, params)
	return normalizeStripeIntent(intent, err)
}

func normalizeStripeIntent(intent *stripeapi.PaymentIntent, err error) (Intent, error) {
	if err != nil {
		var stripeErr *stripeapi.Error
		if errors.As(err, &stripeErr) {
			switch {
			case stripeErr.HTTPStatusCode == http.StatusNotFound, stripeErr.Code == stripeapi.ErrorCodeResourceMissing:
				return Intent{}, ErrIntentNotFound
			case stripeErr.Code == stripeapi.ErrorCodePaymentIntentUnexpectedState:
				return Intent{}, ErrIntentNotCancelable
			}
		}
		return Intent{}, ErrProviderUnavailable
	}
	if intent == nil || intent.Livemode || intent.ID == "" {
		return Intent{}, ErrProviderUnavailable
	}
	return Intent{
		ID:             intent.ID,
		AttemptID:      intent.Metadata[stripeAttemptMetadata],
		ClientSecret:   intent.ClientSecret,
		Currency:       string(intent.Currency),
		Amount:         intent.Amount,
		AmountReceived: intent.AmountReceived,
		Status:         Status(intent.Status),
	}, nil
}
