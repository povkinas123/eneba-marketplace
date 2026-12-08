package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/checkout"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

type checkoutService interface {
	Current(context.Context, uuid.UUID) (checkout.Quote, error)
	Start(context.Context, uuid.UUID, uuid.UUID, []checkout.Entry) (checkout.StartResult, error)
	Status(context.Context, uuid.UUID, uuid.UUID) (checkout.Status, error)
	Cancel(context.Context, uuid.UUID, uuid.UUID) (checkout.Status, error)
	FakeConfirm(context.Context, uuid.UUID, uuid.UUID, string) (checkout.Status, error)
}

type Checkout struct {
	Service       checkoutService
	StripeWebhook http.Handler
}

type CheckoutEntry struct {
	OfferID        string `json:"offer_id" format:"uuid"`
	Quantity       int32  `json:"quantity" minimum:"1" maximum:"99"`
	UnitPriceCents int64  `json:"unit_price_cents" minimum:"0" maximum:"9007199254740991"`
}

type CheckoutLine struct {
	CheckoutEntry
	ProductName string `json:"product_name"`
	SellerName  string `json:"seller_name"`
}

type CheckoutStatus struct {
	AttemptID             string    `json:"attempt_id" format:"uuid"`
	OrderID               string    `json:"order_id" format:"uuid"`
	Status                string    `json:"status" enum:"pending,completed,failed,cancelled"`
	ExpiresAt             time.Time `json:"expires_at"`
	Declined              bool      `json:"declined"`
	CancellationRequested bool      `json:"cancellation_requested"`
}

type CheckoutQuote struct {
	Currency    string          `json:"currency" enum:"EUR"`
	Lines       []CheckoutLine  `json:"lines" nullable:"false"`
	TotalCents  int64           `json:"total_cents" minimum:"0"`
	Unavailable bool            `json:"unavailable"`
	Provider    string          `json:"provider" enum:"stripe,fake"`
	Attempt     *CheckoutStatus `json:"attempt,omitempty"`
}

type startCheckoutInput struct {
	Body struct {
		IdempotencyKey string          `json:"idempotency_key" format:"uuid"`
		Lines          []CheckoutEntry `json:"lines" minItems:"1" maxItems:"50" nullable:"false"`
	}
}

type checkoutAttemptInput struct {
	AttemptID string `path:"attemptId" format:"uuid"`
}

type fakeConfirmationInput struct {
	AttemptID string `path:"attemptId" format:"uuid"`
	Body      struct {
		Outcome string `json:"outcome" enum:"succeeded,declined"`
	}
}

type checkoutStatusOutput struct{ Body CheckoutStatus }
type checkoutQuoteOutput struct{ Body CheckoutQuote }

type startCheckoutOutput struct {
	Body struct {
		CheckoutStatus
		ClientSecret string `json:"client_secret"`
	}
}

func registerCheckout(api huma.API, service checkoutService, auth Authentication) {
	huma.Get(api, "/v1/checkout/current", func(ctx context.Context, _ *struct{}) (*checkoutQuoteOutput, error) {
		if service == nil {
			return nil, checkoutUnavailable()
		}
		quote, err := service.Current(ctx, authenticatedProfile(ctx))
		if err != nil {
			return nil, checkoutError(ctx, err)
		}
		body := CheckoutQuote{
			Currency: "EUR", Lines: make([]CheckoutLine, 0, len(quote.Lines)),
			TotalCents: quote.TotalCents, Unavailable: quote.Unavailable, Provider: quote.Provider,
		}
		if quote.Attempt != nil {
			status := checkoutStatus(*quote.Attempt)
			body.Attempt = &status
		}
		for _, line := range quote.Lines {
			body.Lines = append(body.Lines, CheckoutLine{
				CheckoutEntry: CheckoutEntry{
					OfferID: line.OfferID.String(), Quantity: line.Quantity, UnitPriceCents: line.UnitPriceCents,
				},
				ProductName: line.ProductName, SellerName: line.SellerName,
			})
		}
		return &checkoutQuoteOutput{Body: body}, nil
	}, checkoutOperation(api, auth, "getCheckout", "Read your current checkout"))

	huma.Post(api, "/v1/checkout", func(ctx context.Context, input *startCheckoutInput) (*startCheckoutOutput, error) {
		if service == nil {
			return nil, checkoutUnavailable()
		}
		idempotencyKey, err := parsePurchaseID(input.Body.IdempotencyKey)
		if err != nil {
			return nil, err
		}
		lines := make([]checkout.Entry, 0, len(input.Body.Lines))
		for _, line := range input.Body.Lines {
			offerID, err := parsePurchaseID(line.OfferID)
			if err != nil {
				return nil, err
			}
			lines = append(lines, checkout.Entry{OfferID: offerID, Quantity: line.Quantity, UnitPriceCents: line.UnitPriceCents})
		}
		result, err := service.Start(ctx, authenticatedProfile(ctx), idempotencyKey, lines)
		if err != nil {
			return nil, checkoutError(ctx, err)
		}
		out := &startCheckoutOutput{}
		out.Body.CheckoutStatus = checkoutStatus(result.Status)
		out.Body.ClientSecret = result.ClientSecret
		return out, nil
	}, checkoutOperation(api, auth, "startCheckout", "Reserve your cart and prepare payment", http.StatusConflict))

	huma.Get(api, "/v1/checkout/{attemptId}", func(ctx context.Context, input *checkoutAttemptInput) (*checkoutStatusOutput, error) {
		if service == nil {
			return nil, checkoutUnavailable()
		}
		id, err := parsePurchaseID(input.AttemptID)
		if err != nil {
			return nil, err
		}
		status, err := service.Status(ctx, authenticatedProfile(ctx), id)
		return checkoutStatusResponse(ctx, status, err)
	}, checkoutOperation(api, auth, "getCheckoutStatus", "Read your checkout status", http.StatusNotFound))

	huma.Post(api, "/v1/checkout/{attemptId}/cancel", func(ctx context.Context, input *checkoutAttemptInput) (*checkoutStatusOutput, error) {
		if service == nil {
			return nil, checkoutUnavailable()
		}
		id, err := parsePurchaseID(input.AttemptID)
		if err != nil {
			return nil, err
		}
		status, err := service.Cancel(ctx, authenticatedProfile(ctx), id)
		return checkoutStatusResponse(ctx, status, err)
	}, checkoutOperation(api, auth, "cancelCheckout", "Cancel your checkout", http.StatusNotFound, http.StatusConflict))

	huma.Post(api, "/v1/checkout/{attemptId}/fake-confirm", func(ctx context.Context, input *fakeConfirmationInput) (*checkoutStatusOutput, error) {
		if service == nil {
			return nil, huma.Error404NotFound("Checkout not found")
		}
		id, err := parsePurchaseID(input.AttemptID)
		if err != nil {
			return nil, err
		}
		status, err := service.FakeConfirm(ctx, authenticatedProfile(ctx), id, input.Body.Outcome)
		return checkoutStatusResponse(ctx, status, err)
	}, checkoutOperation(api, auth, "fakeConfirmCheckout", "Confirm a local test payment", http.StatusNotFound, http.StatusConflict))
}

func checkoutStatus(v checkout.Status) CheckoutStatus {
	return CheckoutStatus{
		AttemptID: v.AttemptID.String(), OrderID: v.OrderID.String(), Status: v.State,
		ExpiresAt: v.ExpiresAt, Declined: v.Declined, CancellationRequested: v.CancellationRequested,
	}
}

func checkoutStatusResponse(ctx context.Context, status checkout.Status, err error) (*checkoutStatusOutput, error) {
	if err != nil {
		return nil, checkoutError(ctx, err)
	}
	return &checkoutStatusOutput{Body: checkoutStatus(status)}, nil
}

func checkoutOperation(api huma.API, auth Authentication, id, summary string, extraErrors ...int) func(*huma.Operation) {
	return func(op *huma.Operation) {
		op.OperationID, op.Summary = id, summary
		op.RejectUnknownQueryParameters = true
		op.Errors = append([]int{http.StatusUnprocessableEntity, http.StatusServiceUnavailable}, extraErrors...)
		op.Middlewares = append(op.Middlewares, func(ctx huma.Context, next func(huma.Context)) {
			ctx.SetHeader("Cache-Control", "no-store")
			next(ctx)
		})
		auth.protect(api, op)
		op.Middlewares = append(op.Middlewares, auth.profileMiddleware(api))
	}
}

func checkoutError(ctx context.Context, err error) error {
	switch {
	case errors.Is(err, checkout.ErrNotFound):
		return huma.Error404NotFound("Checkout not found")
	case errors.Is(err, checkout.ErrChanged), errors.Is(err, checkout.ErrPending), errors.Is(err, checkout.ErrStock):
		return huma.Error409Conflict(err.Error())
	case errors.Is(err, checkout.ErrAmount):
		return huma.Error422UnprocessableEntity(err.Error())
	case errors.Is(err, checkout.ErrUnavailable):
		return checkoutUnavailable()
	default:
		slog.ErrorContext(ctx, "Checkout operation failed")
		return checkoutUnavailable()
	}
}

func checkoutUnavailable() error {
	return huma.Error503ServiceUnavailable("Checkout is unavailable")
}
