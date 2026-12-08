package payments

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/stripe/stripe-go/v87/webhook"
)

const maxWebhookBytes = 1 << 20

func (s *Stripe) WebhookHandler(process func(context.Context, Event) error) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBytes))
		if err != nil {
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				http.Error(w, "webhook body too large", http.StatusRequestEntityTooLarge)
			} else {
				http.Error(w, "invalid webhook body", http.StatusBadRequest)
			}
			return
		}

		// Only the stable event and object identifiers are consumed. The
		// processor fetches the complete intent using the pinned SDK version.
		event, err := webhook.ConstructEventWithOptions(body, r.Header.Get("Stripe-Signature"), s.webhookSecret,
			webhook.ConstructEventOptions{IgnoreAPIVersionMismatch: true})
		if err != nil || event.Livemode || event.Account != "" || !strings.HasPrefix(event.ID, "evt_") {
			http.Error(w, "invalid sandbox webhook", http.StatusBadRequest)
			return
		}
		switch string(event.Type) {
		case EventSucceeded, EventPaymentFailed, EventCanceled:
		default:
			w.WriteHeader(http.StatusNoContent)
			return
		}

		var object struct {
			ID     string `json:"id"`
			Object string `json:"object"`
		}
		if event.Data == nil || json.Unmarshal(event.Data.Raw, &object) != nil ||
			object.Object != "payment_intent" || !strings.HasPrefix(object.ID, "pi_") {
			http.Error(w, "invalid payment intent event", http.StatusBadRequest)
			return
		}
		if err := process(r.Context(), Event{ID: event.ID, Type: string(event.Type), IntentID: object.ID}); err != nil {
			http.Error(w, "payment event could not be processed", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
