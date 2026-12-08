package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"eneba.local/monorepo/apps/api/internal/features/cart"
	"github.com/google/uuid"
)

type cartFixture struct {
	quoteLines []cart.QuoteRequestLine
	profile    uuid.UUID
	method     string
	selection  cart.Selection
	quoteError error
	mergeError error
	guestID    uuid.UUID
}

func (f *cartFixture) Quote(_ context.Context, lines []cart.QuoteRequestLine) (cart.Quote, error) {
	f.quoteLines = lines
	if f.quoteError != nil {
		return cart.Quote{}, f.quoteError
	}
	return cart.Quote{Lines: []cart.QuoteLine{
		{QuoteRequestLine: lines[0], Status: cart.Unavailable},
	}}, nil
}

func (f *cartFixture) Selections(_ context.Context, profile uuid.UUID) ([]cart.Selection, error) {
	f.profile, f.method = profile, http.MethodGet
	return nil, nil
}

func (f *cartFixture) AddItem(_ context.Context, profile uuid.UUID, selection cart.Selection) ([]cart.Selection, error) {
	f.profile, f.method, f.selection = profile, http.MethodPost, selection
	return []cart.Selection{selection}, nil
}

func (f *cartFixture) UpdateItem(_ context.Context, profile uuid.UUID, selection cart.Selection) ([]cart.Selection, error) {
	f.profile, f.method, f.selection = profile, http.MethodPut, selection
	return []cart.Selection{selection}, nil
}

func (f *cartFixture) RemoveItem(_ context.Context, profile, offer uuid.UUID) ([]cart.Selection, error) {
	f.profile, f.method, f.selection = profile, http.MethodDelete, cart.Selection{OfferID: offer}
	return nil, nil
}

func (f *cartFixture) MergeGuest(_ context.Context, profile, guestID uuid.UUID, lines []cart.Selection) ([]cart.Selection, error) {
	f.profile, f.guestID = profile, guestID
	return lines, f.mergeError
}

func TestCartQuoteContract(t *testing.T) {
	fixture := &cartFixture{}
	router, spec := New(nil, nil, nil, fixture, nil, Authentication{})
	offer := uuid.New()
	body := fmt.Sprintf(`{"lines":[{"offer_id":%q,"quantity":2,"expected_unit_price_cents":0}]}`, offer)
	response := serveCartRequest(t, router, http.MethodPost, "/v1/cart/quote", body, uuid.Nil)
	if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("quote response = %d, %s", response.Code, response.Body)
	}
	input := fixture.quoteLines[0]
	if input.OfferID != offer || input.Quantity != 2 || input.ExpectedUnitPriceCents == nil || *input.ExpectedUnitPriceCents != 0 {
		t.Fatalf("quote input = %+v, want offer %s at quantity 2 and explicit zero expected cents", input, offer)
	}
	var quote CartQuote
	if err := json.Unmarshal(response.Body.Bytes(), &quote); err != nil {
		t.Fatal(err)
	}
	if quote.Currency != "EUR" || len(quote.Lines) != 1 || quote.Lines[0].Status != cart.Unavailable ||
		quote.Lines[0].Product != nil || quote.Lines[0].UnitPriceCents != nil {
		t.Fatalf("unexpected quote %s", response.Body)
	}
	if spec.Paths["/v1/cart/quote"].Post.OperationID != "quoteCart" {
		t.Fatal("missing cart quote operation")
	}
}

func TestCartQuoteValidation(t *testing.T) {
	// Invalid and empty selections must finish before the store queries PostgreSQL.
	router, _ := New(nil, nil, nil, cart.NewStore(nil), nil, Authentication{})
	const valid = `{"offer_id":"3f776ec2-4c65-497a-8bbf-c2275634c235","quantity":1}`
	for name, body := range map[string]string{
		"missing lines": `{}`,
		"null lines":    `{"lines":null}`,
		"bad offer ID":  `{"lines":[{"offer_id":"invalid","quantity":1}]}`,
		"zero offer ID": `{"lines":[{"offer_id":"00000000-0000-0000-0000-000000000000","quantity":1}]}`,
		"quantity zero": strings.Replace(validQuoteBody(valid), `"quantity":1`, `"quantity":0`, 1),
		"quantity max":  strings.Replace(validQuoteBody(valid), `"quantity":1`, `"quantity":100`, 1),
		"too many":      validQuoteBody(strings.Repeat(valid+",", cart.MaxLines) + valid),
		"duplicate":     validQuoteBody(valid + "," + valid),
		"price lower":   validQuoteBody(strings.TrimSuffix(valid, "}") + `,"expected_unit_price_cents":-1}`),
		"price upper":   validQuoteBody(strings.TrimSuffix(valid, "}") + `,"expected_unit_price_cents":9007199254740992}`),
	} {
		t.Run(name, func(t *testing.T) {
			response := serveCartRequest(t, router, http.MethodPost, "/v1/cart/quote", body, uuid.Nil)
			if response.Code != http.StatusUnprocessableEntity {
				t.Fatalf("validation response = %d, %s", response.Code, response.Body)
			}
		})
	}
	empty := serveCartRequest(t, router, http.MethodPost, "/v1/cart/quote", `{"lines":[]}`, uuid.Nil)
	if empty.Code != http.StatusOK || !strings.Contains(empty.Body.String(), `"lines":[]`) ||
		!strings.Contains(empty.Body.String(), `"subtotal_cents":0`) {
		t.Fatalf("empty quote response = %d, %s", empty.Code, empty.Body)
	}
}

func TestCartSignedInRoutes(t *testing.T) {
	fixture := &cartFixture{}
	offer, profile := uuid.New(), uuid.New()
	router, spec := New(nil, nil, nil, fixture, nil, testAuthentication(profile))
	offerPath := "/v1/cart/items/" + offer.String()
	for _, step := range []struct {
		method, path, body string
		quantity           int32
	}{
		{http.MethodGet, "/v1/cart", "", 0},
		{http.MethodPost, "/v1/cart/items", fmt.Sprintf(`{"offer_id":%q,"quantity":2}`, offer), 2},
		{http.MethodPut, offerPath, `{"quantity":3}`, 3},
		{http.MethodDelete, offerPath, "", 0},
	} {
		t.Run(step.method, func(t *testing.T) {
			unauthenticated := serveCartRequest(t, router, step.method, step.path, step.body, uuid.Nil)
			if unauthenticated.Code != http.StatusUnauthorized ||
				fixture.method == step.method ||
				!strings.HasPrefix(unauthenticated.Header().Get("Content-Type"), "application/problem+json") {
				t.Fatalf("unverified owner response = %d, %s", unauthenticated.Code, unauthenticated.Body)
			}
			verified := serveCartRequest(t, router, step.method, step.path, step.body, profile)
			if verified.Code != http.StatusOK || fixture.method != step.method || fixture.profile != profile ||
				verified.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("verified owner response = %d, %s", verified.Code, verified.Body)
			}
			if step.method != http.MethodGet && (fixture.selection.OfferID != offer || fixture.selection.Quantity != step.quantity) {
				t.Fatalf("offer mutation = %+v", fixture.selection)
			}
		})
	}
	put := spec.Paths["/v1/cart/items/{offerId}"].Put
	if put.OperationID != "updateCartItem" || len(put.Parameters) != 1 || put.Parameters[0].Name != "offerId" {
		t.Fatal("update operation has no typed offer ID")
	}
}

func TestCartQuoteUnavailableSanitizesError(t *testing.T) {
	const privateMessage = "private database detail"
	router, _ := New(nil, nil, nil, &cartFixture{quoteError: errors.New(privateMessage)}, nil, Authentication{})
	response := serveCartRequest(t, router, http.MethodPost, "/v1/cart/quote", `{"lines":[]}`, uuid.Nil)
	if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), privateMessage) {
		t.Fatalf("upstream failure response = %d, %s", response.Code, response.Body)
	}
}

func validQuoteBody(lines string) string {
	return `{"lines":[` + lines + `]}`
}

func serveCartRequest(t *testing.T, handler http.Handler, method, path, body string, profile uuid.UUID) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Profile-ID", "f7cc817f-b9b1-42eb-9d26-e35d1caf34eb")
	if profile != uuid.Nil {
		request.Header.Set("Authorization", "Bearer "+profile.String())
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func testAuthentication(profile uuid.UUID) Authentication {
	return Authentication{
		VerifyToken: func(_ context.Context, value string) (uuid.UUID, error) {
			return uuid.Parse(value)
		},
		ResolveProfile: func(_ context.Context, _ uuid.UUID) (uuid.UUID, error) {
			return profile, nil
		},
	}
}

func TestGuestCartMergeContract(t *testing.T) {
	fixture := &cartFixture{}
	guest, offer, profile := uuid.New(), uuid.New(), uuid.New()
	router, spec := New(nil, nil, nil, fixture, nil, testAuthentication(profile))
	body := fmt.Sprintf(`{"guest_cart_id":%q,"lines":[{"offer_id":%q,"quantity":2}]}`, guest, offer)
	response := serveCartRequest(t, router, http.MethodPost, "/v1/cart/merge", body, profile)
	if response.Code != http.StatusOK || fixture.guestID != guest || fixture.profile != profile || !strings.Contains(response.Body.String(), offer.String()) {
		t.Fatalf("merge response = %d, %s; guest = %s; profile = %s", response.Code, response.Body, fixture.guestID, fixture.profile)
	}
	op := spec.Paths["/v1/cart/merge"].Post
	if op.OperationID != "mergeGuestCart" || len(op.Security) != 1 || op.Security[0][bearerSecurity] == nil {
		t.Fatal("merge operation has no bearer security")
	}
	if len(spec.Paths["/v1/cart/quote"].Post.Security) != 0 {
		t.Fatal("public quote requires credentials")
	}

	fixture.mergeError = cart.ErrGuestMergeConflict
	response = serveCartRequest(t, router, http.MethodPost, "/v1/cart/merge", body, profile)
	if response.Code != http.StatusConflict {
		t.Fatalf("changed replay response = %d, %s", response.Code, response.Body)
	}
}
