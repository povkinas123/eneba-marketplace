package payments

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	stripeapi "github.com/stripe/stripe-go/v87"
)

func TestStripeCreateIntentRequest(t *testing.T) {
	intentRequest := IntentRequest{
		AttemptID: "attempt-fixture", Amount: 499, Currency: EUR, IdempotencyKey: "checkout-fixture",
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v1/payment_intents" {
			t.Errorf("unexpected Stripe request %s %s", r.Method, r.URL.Path)
		}
		if key := r.Header.Get("Idempotency-Key"); key != intentRequest.IdempotencyKey {
			t.Errorf("idempotency key = %q, want %q", key, intentRequest.IdempotencyKey)
		}
		if err := r.ParseForm(); err != nil {
			t.Errorf("parse Stripe request: %v", err)
		}
		for field, want := range map[string]string{
			"amount": "499", "currency": EUR, "capture_method": "automatic",
			"allowed_payment_method_types[0]": "card", "metadata[checkout_attempt_id]": intentRequest.AttemptID,
		} {
			if got := r.PostForm.Get(field); got != want {
				t.Errorf("Stripe field %s = %q, want %q", field, got, want)
			}
		}
		for _, field := range []string{"payment_method_types[0]", "confirm", "payment_method"} {
			if r.PostForm.Has(field) {
				t.Errorf("unexpected Stripe field %s", field)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"object":"payment_intent","id":"pi_fixture","client_secret":"client-secret-fixture","livemode":false,"currency":"eur","amount":499,"status":"requires_payment_method","metadata":{"checkout_attempt_id":"attempt-fixture"}}`)
	}))
	defer server.Close()
	backends := stripeapi.NewBackendsWithConfig(&stripeapi.BackendConfig{
		URL: stripeapi.String(server.URL), HTTPClient: server.Client(),
		LeveledLogger: &stripeapi.LeveledLogger{Level: stripeapi.LevelNull},
	})
	provider := &Stripe{client: stripeapi.NewClient("sk_test_fixture", stripeapi.WithBackends(backends))}
	intent, err := provider.CreateIntent(context.Background(), intentRequest)
	if err != nil {
		t.Fatalf("create Stripe intent: %v", err)
	}
	want := Intent{
		ID: "pi_fixture", AttemptID: intentRequest.AttemptID, ClientSecret: "client-secret-fixture",
		Currency: EUR, Amount: 499, Status: RequiresPaymentMethod,
	}
	if intent != want {
		t.Fatalf("Stripe intent = %#v, want %#v", intent, want)
	}
}
