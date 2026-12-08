package cart

import (
	"context"
	"errors"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/cart/internal/cartsql"
	"github.com/google/uuid"
)

const (
	MaxLines    = 50
	MaxQuantity = 99
	MaxCents    = 1<<53 - 1
)

var (
	ErrInvalidSelection = errors.New("cart selections must have unique offer IDs, valid quantities and valid expected prices")
	errQuoteTotal       = errors.New("cart quote exceeds the supported euro cents range")
)

type Selection struct {
	OfferID  uuid.UUID
	Quantity int32
}

type QuoteRequestLine struct {
	Selection
	ExpectedUnitPriceCents *int64
}

type Product struct {
	Slug, Name, Platform, Region string
	ImageURL                     *string
}

type Seller struct {
	Slug, Name string
}

type Status string

const (
	Available         Status = "available"
	InsufficientStock Status = "insufficient_stock"
	OutOfStock        Status = "out_of_stock"
	Unavailable       Status = "unavailable"
)

type QuoteLine struct {
	QuoteRequestLine
	Product           *Product
	Seller            *Seller
	Status            Status
	UnitPriceCents    *int64
	AvailableQuantity int64
	PriceChanged      bool
	LineSubtotalCents *int64
}

type Quote struct {
	Lines               []QuoteLine
	SubtotalCents       int64
	HasUnavailableLines bool
}

func (s *Store) Quote(ctx context.Context, lines []QuoteRequestLine) (Quote, error) {
	if len(lines) > MaxLines {
		return Quote{}, ErrInvalidSelection
	}
	ids := make([]uuid.UUID, 0, len(lines))
	seen := make(map[uuid.UUID]bool, len(lines))
	for _, line := range lines {
		expected := line.ExpectedUnitPriceCents
		if !validSelection(line.Selection) || seen[line.OfferID] ||
			(expected != nil && (*expected < 0 || *expected > MaxCents)) {
			return Quote{}, ErrInvalidSelection
		}
		seen[line.OfferID] = true
		ids = append(ids, line.OfferID)
	}
	if len(ids) == 0 {
		return priceQuote(lines, nil)
	}
	offers, err := s.queries.ListQuoteOffers(ctx, ids)
	if err != nil {
		return Quote{}, fmt.Errorf("read cart quote offers: %w", err)
	}
	return priceQuote(lines, offers)
}

func priceQuote(lines []QuoteRequestLine, offers []cartsql.ListQuoteOffersRow) (Quote, error) {
	byID := make(map[uuid.UUID]cartsql.ListQuoteOffersRow, len(offers))
	for _, offer := range offers {
		byID[offer.OfferID] = offer
	}
	quote := Quote{Lines: make([]QuoteLine, 0, len(lines))}
	for _, request := range lines {
		offer, found := byID[request.OfferID]
		line := QuoteLine{QuoteRequestLine: request, Status: Unavailable}
		if found {
			if offer.PriceCents > MaxCents {
				return Quote{}, errQuoteTotal
			}
			line.Product = &Product{
				Slug: offer.ProductSlug, Name: offer.ProductName, Platform: offer.Platform,
				Region: offer.Region, ImageURL: offer.ImageUrl,
			}
			line.Seller = &Seller{Slug: offer.SellerSlug, Name: offer.SellerName}
			line.UnitPriceCents = new(offer.PriceCents)
			line.AvailableQuantity = offer.AvailableQuantity
			line.PriceChanged = request.ExpectedUnitPriceCents != nil && *request.ExpectedUnitPriceCents != offer.PriceCents
			line.Status = stockStatus(offer.AvailableQuantity, request.Quantity)
		}
		if line.Status == Available {
			quantity := int64(line.Quantity)
			if offer.PriceCents > (MaxCents-quote.SubtotalCents)/quantity {
				return Quote{}, errQuoteTotal
			}
			line.LineSubtotalCents = new(offer.PriceCents * quantity)
			quote.SubtotalCents += *line.LineSubtotalCents
		} else {
			quote.HasUnavailableLines = true
		}
		quote.Lines = append(quote.Lines, line)
	}
	return quote, nil
}

func stockStatus(available int64, requested int32) Status {
	switch {
	case available == 0:
		return OutOfStock
	case available < int64(requested):
		return InsufficientStock
	default:
		return Available
	}
}

func validSelection(selection Selection) bool {
	return selection.OfferID != uuid.Nil && selection.Quantity > 0 && selection.Quantity <= MaxQuantity
}
