package email

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const (
	testSecret  = "local-test-signing-secret-for-email-only"
	testOrderID = "3067d40b-a7be-4b48-aebe-438cc2914ee3"
	testAddress = "customer@example.test"
	testPayload = `{"template":"order-delivered","to":"customer@example.test","orderId":"3067d40b-a7be-4b48-aebe-438cc2914ee3"}`
)

func TestSendOrderDelivered(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/internal/email" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		if contentType := r.Header.Get("Content-Type"); contentType != "application/json" {
			t.Errorf("content type = %q", contentType)
		}
		body, err := io.ReadAll(r.Body)
		if err != nil || string(body) != testPayload {
			t.Errorf("body = %q; error = %v", body, err)
		}
		if timestamp := r.Header.Get("X-Email-Timestamp"); timestamp != "1796720000" {
			t.Errorf("timestamp = %q", timestamp)
		}
		if signature := r.Header.Get("X-Email-Signature"); signature != "v1=556c053525473624d13fe744ea5174babd11247a27f809d5eb03f07a4964ac94" {
			t.Errorf("signature = %q", signature)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()

	client, err := NewClient(server.URL, testSecret)
	if err != nil {
		t.Fatal(err)
	}
	client.now = func() time.Time { return time.Unix(1796720000, 0) }
	if err := client.SendOrderDelivered(t.Context(), testAddress, testOrderID); err != nil {
		t.Fatal(err)
	}
}

func TestSendOrderDeliveredRejectsRedirect(t *testing.T) {
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		t.Error("followed the redirect")
		w.WriteHeader(http.StatusNoContent)
	}))
	defer target.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
	}))
	defer server.Close()

	client, err := NewClient(server.URL, testSecret)
	if err != nil {
		t.Fatal(err)
	}
	if err := client.SendOrderDelivered(t.Context(), testAddress, testOrderID); err == nil ||
		!strings.Contains(err.Error(), "307") {
		t.Fatalf("expected 307 transport error, got %v", err)
	}
}
