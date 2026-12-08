package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"reflect"

	"eneba.local/monorepo/apps/api/internal/features/cart"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

type cartService interface {
	Quote(context.Context, []cart.QuoteRequestLine) (cart.Quote, error)
	Selections(context.Context, uuid.UUID) ([]cart.Selection, error)
	AddItem(context.Context, uuid.UUID, cart.Selection) ([]cart.Selection, error)
	UpdateItem(context.Context, uuid.UUID, cart.Selection) ([]cart.Selection, error)
	RemoveItem(context.Context, uuid.UUID, uuid.UUID) ([]cart.Selection, error)
	MergeGuest(context.Context, uuid.UUID, uuid.UUID, []cart.Selection) ([]cart.Selection, error)
}

type CartSelection struct {
	OfferID  string `json:"offer_id" format:"uuid"`
	Quantity int32  `json:"quantity" minimum:"1" maximum:"99"`
}

type CartQuoteRequestLine struct {
	CartSelection
	ExpectedUnitPriceCents *int64 `json:"expected_unit_price_cents,omitempty" minimum:"0" maximum:"9007199254740991" doc:"Previously displayed EUR unit price used for comparison"`
}

type cartQuoteInput struct {
	Body struct {
		Lines []CartQuoteRequestLine `json:"lines" maxItems:"50" nullable:"false"`
	}
}

type cartMergeGuestInput struct {
	Body struct {
		GuestCartID string          `json:"guest_cart_id" format:"uuid"`
		Lines       []CartSelection `json:"lines" minItems:"1" maxItems:"50" nullable:"false"`
	}
}

type cartAddItemInput struct {
	Body CartSelection
}

type cartItemPath struct {
	OfferID string `path:"offerId" format:"uuid"`
}

type cartUpdateItemInput struct {
	OfferID string `path:"offerId" format:"uuid"`
	Body    struct {
		Quantity int32 `json:"quantity" minimum:"1" maximum:"99"`
	}
}

type CartQuote struct {
	Currency            string          `json:"currency" enum:"EUR"`
	Lines               []CartQuoteLine `json:"lines" nullable:"false"`
	SubtotalCents       int64           `json:"subtotal_cents" minimum:"0" doc:"Subtotal of fully fillable lines in EUR cents"`
	HasUnavailableLines bool            `json:"has_unavailable_lines"`
}

type CartQuoteLine struct {
	CartSelection
	ExpectedUnitPriceCents *int64            `json:"expected_unit_price_cents" minimum:"0"`
	UnitPriceCents         *int64            `json:"unit_price_cents" minimum:"0"`
	AvailableQuantity      int64             `json:"available_quantity" minimum:"0"`
	PriceChanged           bool              `json:"price_changed"`
	Status                 cart.Status       `json:"status" enum:"available,insufficient_stock,out_of_stock,unavailable"`
	LineSubtotalCents      *int64            `json:"line_subtotal_cents" minimum:"0" doc:"Null when the full requested quantity cannot be supplied"`
	Product                *CartQuoteProduct `json:"product"`
	Seller                 *CartQuoteSeller  `json:"seller"`
}

func (CartQuoteLine) Schema(registry huma.Registry) *huma.Schema {
	// Huma's nullable field tag only applies to inline schemas, not references.
	type fields CartQuoteLine
	schema := huma.SchemaFromType(registry, reflect.TypeFor[fields]())
	for _, field := range []string{"product", "seller"} {
		schema.Properties[field] = &huma.Schema{
			AnyOf: []*huma.Schema{schema.Properties[field], {Type: "null"}},
		}
	}
	return schema
}

type CartQuoteProduct struct {
	Slug     string  `json:"slug"`
	Name     string  `json:"name"`
	Platform string  `json:"platform"`
	Region   string  `json:"region"`
	ImageURL *string `json:"image_url"`
}

type CartQuoteSeller struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
}

type CartSelections struct {
	Lines []CartSelection `json:"lines" nullable:"false"`
}

type cartQuoteOutput struct {
	Body CartQuote
}

type cartSelectionsOutput struct {
	Body CartSelections
}

func registerCart(api huma.API, service cartService, auth Authentication) {
	huma.Post(api, "/v1/cart/quote", func(ctx context.Context, input *cartQuoteInput) (*cartQuoteOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		lines := make([]cart.QuoteRequestLine, 0, len(input.Body.Lines))
		for _, line := range input.Body.Lines {
			selection, err := parseCartSelection(line.OfferID, line.Quantity)
			if err != nil {
				return nil, err
			}
			lines = append(lines, cart.QuoteRequestLine{
				Selection: selection, ExpectedUnitPriceCents: line.ExpectedUnitPriceCents,
			})
		}
		quote, err := service.Quote(ctx, lines)
		if err != nil {
			return nil, cartError(ctx, err)
		}
		return &cartQuoteOutput{Body: cartQuote(quote)}, nil
	}, cartOperation(api, auth, "quoteCart", "Quote cart selections", false))

	huma.Post(api, "/v1/cart/merge", func(ctx context.Context, input *cartMergeGuestInput) (*cartSelectionsOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		guestID, err := uuid.Parse(input.Body.GuestCartID)
		if err != nil || guestID == uuid.Nil {
			return nil, huma.Error422UnprocessableEntity("A guest cart ID must be a nonzero UUID")
		}
		lines := make([]cart.Selection, 0, len(input.Body.Lines))
		for _, line := range input.Body.Lines {
			selection, err := parseCartSelection(line.OfferID, line.Quantity)
			if err != nil {
				return nil, err
			}
			lines = append(lines, selection)
		}
		selections, err := service.MergeGuest(ctx, authenticatedProfile(ctx), guestID, lines)
		return cartSelections(ctx, selections, err)
	}, cartOperation(api, auth, "mergeGuestCart", "Merge guest cart selections", true, http.StatusConflict, http.StatusNotFound))

	huma.Get(api, "/v1/cart", func(ctx context.Context, _ *struct{}) (*cartSelectionsOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		selections, err := service.Selections(ctx, authenticatedProfile(ctx))
		return cartSelections(ctx, selections, err)
	}, cartOperation(api, auth, "getCart", "Get active cart selections", true))

	huma.Post(api, "/v1/cart/items", func(ctx context.Context, input *cartAddItemInput) (*cartSelectionsOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		selection, err := parseCartSelection(input.Body.OfferID, input.Body.Quantity)
		if err != nil {
			return nil, err
		}
		selections, err := service.AddItem(ctx, authenticatedProfile(ctx), selection)
		return cartSelections(ctx, selections, err)
	}, cartOperation(api, auth, "addCartItem", "Add to a cart selection", true, http.StatusNotFound, http.StatusConflict))

	huma.Put(api, "/v1/cart/items/{offerId}", func(ctx context.Context, input *cartUpdateItemInput) (*cartSelectionsOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		selection, err := parseCartSelection(input.OfferID, input.Body.Quantity)
		if err != nil {
			return nil, err
		}
		selections, err := service.UpdateItem(ctx, authenticatedProfile(ctx), selection)
		return cartSelections(ctx, selections, err)
	}, cartOperation(api, auth, "updateCartItem", "Set an absolute cart quantity", true, http.StatusNotFound, http.StatusConflict))

	huma.Delete(api, "/v1/cart/items/{offerId}", func(ctx context.Context, input *cartItemPath) (*cartSelectionsOutput, error) {
		if service == nil {
			return nil, cartUnavailable()
		}
		id, err := parseCartOfferID(input.OfferID)
		if err != nil {
			return nil, err
		}
		selections, err := service.RemoveItem(ctx, authenticatedProfile(ctx), id)
		return cartSelections(ctx, selections, err)
	}, cartOperation(api, auth, "removeCartItem", "Remove a cart selection", true, http.StatusConflict))
}

func cartOperation(api huma.API, auth Authentication, id, summary string, authenticated bool, extraErrors ...int) func(*huma.Operation) {
	return func(op *huma.Operation) {
		op.OperationID = id
		op.Summary = summary
		op.RejectUnknownQueryParameters = true
		op.Errors = append([]int{http.StatusUnprocessableEntity, http.StatusServiceUnavailable}, extraErrors...)
		op.Middlewares = append(op.Middlewares, func(ctx huma.Context, next func(huma.Context)) {
			ctx.SetHeader("Cache-Control", "no-store")
			next(ctx)
		})
		if authenticated {
			auth.protect(api, op)
			op.Middlewares = append(op.Middlewares, auth.profileMiddleware(api))
		}
	}
}

func parseCartSelection(rawID string, quantity int32) (cart.Selection, error) {
	id, err := parseCartOfferID(rawID)
	return cart.Selection{OfferID: id, Quantity: quantity}, err
}

func parseCartOfferID(rawID string) (uuid.UUID, error) {
	id, err := uuid.Parse(rawID)
	if err != nil || id == uuid.Nil {
		return uuid.Nil, huma.Error422UnprocessableEntity("An offer ID must be a nonzero UUID")
	}
	return id, nil
}

func cartError(ctx context.Context, err error) error {
	switch {
	case errors.Is(err, cart.ErrInvalidSelection), errors.Is(err, cart.ErrCartLimit):
		return huma.Error422UnprocessableEntity(err.Error())
	case errors.Is(err, cart.ErrProfileNotFound):
		return huma.Error401Unauthorized("Sign in to access your cart")
	case errors.Is(err, cart.ErrOfferNotFound):
		return huma.Error404NotFound("Offer not found")
	case errors.Is(err, cart.ErrGuestMergeConflict), errors.Is(err, cart.ErrCheckoutPending):
		return huma.Error409Conflict(err.Error())
	default:
		slog.ErrorContext(ctx, "Cart operation failed", "error", err)
		return cartUnavailable()
	}
}

func cartUnavailable() error {
	return huma.Error503ServiceUnavailable("Cart data is unavailable")
}

func cartQuote(quote cart.Quote) CartQuote {
	result := CartQuote{
		Currency: "EUR", Lines: make([]CartQuoteLine, 0, len(quote.Lines)),
		SubtotalCents: quote.SubtotalCents, HasUnavailableLines: quote.HasUnavailableLines,
	}
	for _, line := range quote.Lines {
		entry := CartQuoteLine{
			CartSelection:          CartSelection{OfferID: line.OfferID.String(), Quantity: line.Quantity},
			ExpectedUnitPriceCents: line.ExpectedUnitPriceCents, UnitPriceCents: line.UnitPriceCents,
			AvailableQuantity: line.AvailableQuantity, PriceChanged: line.PriceChanged,
			Status: line.Status, LineSubtotalCents: line.LineSubtotalCents,
		}
		if line.Product != nil {
			entry.Product = &CartQuoteProduct{
				Slug: line.Product.Slug, Name: line.Product.Name, Platform: line.Product.Platform,
				Region: line.Product.Region, ImageURL: line.Product.ImageURL,
			}
		}
		if line.Seller != nil {
			entry.Seller = &CartQuoteSeller{Slug: line.Seller.Slug, Name: line.Seller.Name}
		}
		result.Lines = append(result.Lines, entry)
	}
	return result
}

func cartSelections(ctx context.Context, selections []cart.Selection, err error) (*cartSelectionsOutput, error) {
	if err != nil {
		return nil, cartError(ctx, err)
	}
	lines := make([]CartSelection, 0, len(selections))
	for _, selection := range selections {
		lines = append(lines, CartSelection{OfferID: selection.OfferID.String(), Quantity: selection.Quantity})
	}
	return &cartSelectionsOutput{Body: CartSelections{Lines: lines}}, nil
}
