package cart

import (
	"errors"
	"reflect"
	"testing"

	"eneba.local/monorepo/apps/api/internal/features/cart/internal/cartsql"
	"github.com/google/uuid"
)

func TestPriceQuote(t *testing.T) {
	first, second, free, shortage, soldOut, missing := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	lines := []QuoteRequestLine{
		{Selection: Selection{OfferID: first, Quantity: 2}, ExpectedUnitPriceCents: new(int64(0))},
		{Selection: Selection{OfferID: missing, Quantity: 4}},
		{Selection: Selection{OfferID: shortage, Quantity: 3}, ExpectedUnitPriceCents: new(int64(100))},
		{Selection: Selection{OfferID: second, Quantity: 3}},
		{Selection: Selection{OfferID: free, Quantity: 1}, ExpectedUnitPriceCents: new(int64(0))},
		{Selection: Selection{OfferID: soldOut, Quantity: 1}, ExpectedUnitPriceCents: new(int64(80))},
	}
	quote, err := priceQuote(lines, []cartsql.ListQuoteOffersRow{
		{OfferID: free, PriceCents: 0, AvailableQuantity: 2},
		{OfferID: shortage, PriceCents: 199, AvailableQuantity: 2},
		{OfferID: first, PriceCents: 599, AvailableQuantity: 2, SellerName: "Seller A", ProductName: "The Game"},
		{OfferID: soldOut, PriceCents: 80, AvailableQuantity: 0},
		{OfferID: second, PriceCents: 125, AvailableQuantity: 90},
	})
	if err != nil {
		t.Fatal(err)
	}
	if quote.SubtotalCents != 1573 || !quote.HasUnavailableLines || len(quote.Lines) != len(lines) {
		t.Fatalf("unexpected quote totals: %+v", quote)
	}
	wants := []struct {
		status   Status
		price    *int64
		subtotal *int64
		changed  bool
	}{
		{Available, new(int64(599)), new(int64(1198)), true},
		{Unavailable, nil, nil, false},
		{InsufficientStock, new(int64(199)), nil, true},
		{Available, new(int64(125)), new(int64(375)), false},
		{Available, new(int64(0)), new(int64(0)), false},
		{OutOfStock, new(int64(80)), nil, false},
	}
	for i, line := range quote.Lines {
		want := wants[i]
		if !reflect.DeepEqual(line.QuoteRequestLine, lines[i]) || line.Status != want.status ||
			!reflect.DeepEqual(line.UnitPriceCents, want.price) || !reflect.DeepEqual(line.LineSubtotalCents, want.subtotal) ||
			line.PriceChanged != want.changed {
			t.Errorf("unexpected line at index %d: %+v", i, line)
		}
	}
	if quote.Lines[0].Seller.Name != "Seller A" || quote.Lines[0].Product.Name != "The Game" ||
		quote.Lines[1].Seller != nil || quote.Lines[1].Product != nil {
		t.Fatal("wanted display data only for known offers")
	}
}

func TestPriceQuoteRejectsUnsafeTotals(t *testing.T) {
	first, second := uuid.New(), uuid.New()
	offers := []cartsql.ListQuoteOffersRow{
		{OfferID: first, PriceCents: MaxCents, AvailableQuantity: 2},
		{OfferID: second, PriceCents: 1, AvailableQuantity: 1},
	}
	for name, lines := range map[string][]QuoteRequestLine{
		"line": {{Selection: Selection{OfferID: first, Quantity: 2}}},
		"sum": {
			{Selection: Selection{OfferID: first, Quantity: 1}},
			{Selection: Selection{OfferID: second, Quantity: 1}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := priceQuote(lines, offers); !errors.Is(err, errQuoteTotal) {
				t.Fatalf("got error %v, want unrepresentable price total", err)
			}
		})
	}
}
