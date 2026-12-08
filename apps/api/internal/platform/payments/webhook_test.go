package payments

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stripe/stripe-go/v87/webhook"
)

const testWebhookSecret = "whsec_sandboxfixture"
const exampleEvent = `{"object":"event","id":"evt_purchase","type":"payment_intent.succeeded","api_version":"2025-03-31.basil","livemode":false,"data":{"object":{"object":"payment_intent","id":"pi_purchase","amount_received":499,"client_secret":"sandbox-sensitive-placeholder"}}}`

func TestStripeWebhook(t *testing.T) {
	provider := &Stripe{webhookSecret: testWebhookSecret}
	for _, tc := range []struct {
		name      string
		payload   string
		timestamp time.Time
		tamper    bool
		loseEvent bool
		status    int
		processed bool
	}{
		{name: "signed event", payload: exampleEvent, status: http.StatusNoContent, processed: true},
		{name: "tampered raw body", payload: exampleEvent, tamper: true, status: http.StatusBadRequest},
		{name: "stale signature", payload: exampleEvent, timestamp: time.Now().Add(-10 * time.Minute), status: http.StatusBadRequest},
		{name: "live event", payload: strings.Replace(exampleEvent, `"livemode":false`, `"livemode":true`, 1), status: http.StatusBadRequest},
		{name: "connected event", payload: strings.Replace(exampleEvent, `"livemode":false`, `"livemode":false,"account":"acct_other"`, 1), status: http.StatusBadRequest},
		{name: "malformed payment object", payload: strings.Replace(exampleEvent, `"data":{"object"`, `"data":{"other"`, 1), status: http.StatusBadRequest},
		{name: "irrelevant event", payload: strings.Replace(exampleEvent, EventSucceeded, "charge.succeeded", 1), status: http.StatusNoContent},
		{name: "processor error", payload: exampleEvent, loseEvent: true, status: http.StatusServiceUnavailable, processed: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			signature := webhook.GenerateTestSignedPayload(&webhook.UnsignedPayload{
				Payload: []byte(tc.payload), Secret: testWebhookSecret, Timestamp: tc.timestamp,
			})
			body := tc.payload
			if tc.tamper {
				body += "\n"
			}
			req := httptest.NewRequest(http.MethodPost, "/v1/webhooks/stripe", strings.NewReader(body))
			req.Header.Set("Stripe-Signature", signature.Header)
			response := httptest.NewRecorder()
			var called bool
			provider.WebhookHandler(func(_ context.Context, event Event) error {
				called = true
				want := Event{ID: "evt_purchase", Type: EventSucceeded, IntentID: "pi_purchase"}
				if event != want {
					t.Fatalf("event = %#v, want %#v", event, want)
				}
				if tc.loseEvent {
					return errors.New("db write failed")
				}
				return nil
			}).ServeHTTP(response, req)

			if response.Code != tc.status || called != tc.processed {
				t.Fatalf("response=%d processed=%t, want %d/%t", response.Code, called, tc.status, tc.processed)
			}
			if strings.Contains(response.Body.String(), "sandbox-sensitive-placeholder") ||
				strings.Contains(response.Body.String(), "db write failed") {
				t.Fatal("webhook leaked provider or processor internals")
			}
		})
	}
}

func TestStripeWebhookBodyLimit(t *testing.T) {
	provider := &Stripe{webhookSecret: testWebhookSecret}
	request := httptest.NewRequest(http.MethodPost, "/v1/webhooks/stripe", strings.NewReader(strings.Repeat("x", maxWebhookBytes+1)))
	response := httptest.NewRecorder()
	provider.WebhookHandler(func(context.Context, Event) error {
		t.Fatal("oversized webhook reached the processor")
		return nil
	}).ServeHTTP(response, request)
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("response = %d, want 413", response.Code)
	}
}
