package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/orders"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

type orderService interface {
	ListOrders(context.Context, uuid.UUID, int32, int32) (orders.Page[orders.Order], error)
	GetOrder(context.Context, uuid.UUID, uuid.UUID) (orders.Detail, error)
	ListKeys(context.Context, uuid.UUID, int32, int32) (orders.Page[orders.PurchasedKey], error)
	RevealKey(context.Context, uuid.UUID, uuid.UUID) (string, error)
}

type purchasePageInput struct {
	Page     int32 `query:"page" default:"1" minimum:"1" maximum:"1000000"`
	PageSize int32 `query:"page_size" default:"24" minimum:"1" maximum:"100"`
}

type orderIDInput struct {
	OrderID string `path:"orderId" format:"uuid"`
}

type keyIDInput struct {
	KeyID string `path:"keyId" format:"uuid"`
}

type OrderSummary struct {
	ID         string        `json:"id" format:"uuid"`
	Status     orders.Status `json:"status" enum:"placed,fulfilled,cancelled"`
	CreatedAt  time.Time     `json:"created_at"`
	TotalCents int64         `json:"total_cents" minimum:"0"`
	Currency   string        `json:"currency" enum:"EUR"`
}

type OrderKeyReference struct {
	ID string `json:"id" format:"uuid"`
}

type OrderItem struct {
	ID             string              `json:"id" format:"uuid"`
	ProductName    string              `json:"product_name"`
	SellerName     string              `json:"seller_name"`
	Quantity       int32               `json:"quantity" minimum:"1"`
	UnitPriceCents int64               `json:"unit_price_cents" minimum:"0"`
	Keys           []OrderKeyReference `json:"keys" nullable:"false"`
}

type OrderDetail struct {
	OrderSummary
	Items []OrderItem `json:"items" nullable:"false"`
}

type PurchasedKey struct {
	ID          string    `json:"id" format:"uuid"`
	OrderID     string    `json:"order_id" format:"uuid"`
	OrderItemID string    `json:"order_item_id" format:"uuid"`
	ProductName string    `json:"product_name"`
	SellerName  string    `json:"seller_name"`
	PurchasedAt time.Time `json:"purchased_at"`
}

type OrderPage struct {
	Orders   []OrderSummary `json:"orders" nullable:"false"`
	Page     int32          `json:"page" minimum:"1"`
	PageSize int32          `json:"page_size" minimum:"1"`
	Total    int64          `json:"total" minimum:"0"`
}

type PurchasedKeyPage struct {
	Keys     []PurchasedKey `json:"keys" nullable:"false"`
	Page     int32          `json:"page" minimum:"1"`
	PageSize int32          `json:"page_size" minimum:"1"`
	Total    int64          `json:"total" minimum:"0"`
}

type orderPageOutput struct {
	Body OrderPage
}

type orderDetailOutput struct {
	Body OrderDetail
}

type purchasedKeyPageOutput struct {
	Body PurchasedKeyPage
}

type keyRevealOutput struct {
	Body struct {
		Code string `json:"code"`
	}
}

func registerOrders(api huma.API, service orderService, auth Authentication) {
	huma.Get(api, "/v1/me/orders", func(ctx context.Context, input *purchasePageInput) (*orderPageOutput, error) {
		if service == nil {
			return nil, purchaseUnavailable()
		}
		page, err := service.ListOrders(ctx, authenticatedProfile(ctx), input.Page, input.PageSize)
		if err != nil {
			return nil, purchaseError(ctx, err)
		}
		body := OrderPage{
			Orders: make([]OrderSummary, 0, len(page.Entries)), Page: input.Page, PageSize: input.PageSize, Total: page.Total,
		}
		for _, order := range page.Entries {
			body.Orders = append(body.Orders, orderSummary(order))
		}
		return &orderPageOutput{Body: body}, nil
	}, purchaseOperation(api, auth, "listMyOrders", "List your orders"))

	huma.Get(api, "/v1/me/orders/{orderId}", func(ctx context.Context, input *orderIDInput) (*orderDetailOutput, error) {
		id, err := parsePurchaseID(input.OrderID)
		if err != nil {
			return nil, err
		}
		if service == nil {
			return nil, purchaseUnavailable()
		}
		order, err := service.GetOrder(ctx, authenticatedProfile(ctx), id)
		if err != nil {
			return nil, purchaseError(ctx, err)
		}
		body := OrderDetail{OrderSummary: orderSummary(order.Order), Items: make([]OrderItem, 0, len(order.Items))}
		for _, line := range order.Items {
			item := OrderItem{
				ID: line.ID.String(), ProductName: line.ProductName, SellerName: line.SellerName,
				Quantity: line.Quantity, UnitPriceCents: line.UnitPriceCents,
				Keys: make([]OrderKeyReference, 0, len(line.KeyIDs)),
			}
			for _, keyID := range line.KeyIDs {
				item.Keys = append(item.Keys, OrderKeyReference{ID: keyID.String()})
			}
			body.Items = append(body.Items, item)
		}
		return &orderDetailOutput{Body: body}, nil
	}, purchaseOperation(api, auth, "getMyOrder", "Get your order", http.StatusNotFound))

	huma.Get(api, "/v1/me/keys", func(ctx context.Context, input *purchasePageInput) (*purchasedKeyPageOutput, error) {
		if service == nil {
			return nil, purchaseUnavailable()
		}
		page, err := service.ListKeys(ctx, authenticatedProfile(ctx), input.Page, input.PageSize)
		if err != nil {
			return nil, purchaseError(ctx, err)
		}
		body := PurchasedKeyPage{
			Keys: make([]PurchasedKey, 0, len(page.Entries)), Page: input.Page, PageSize: input.PageSize, Total: page.Total,
		}
		for _, key := range page.Entries {
			body.Keys = append(body.Keys, PurchasedKey{
				ID: key.ID.String(), OrderID: key.OrderID.String(), OrderItemID: key.OrderItemID.String(),
				ProductName: key.ProductName, SellerName: key.SellerName, PurchasedAt: key.PurchasedAt,
			})
		}
		return &purchasedKeyPageOutput{Body: body}, nil
	}, purchaseOperation(api, auth, "listMyKeys", "List your purchased keys"))

	huma.Post(api, "/v1/me/keys/{keyId}/reveal", func(ctx context.Context, input *keyIDInput) (*keyRevealOutput, error) {
		id, err := parsePurchaseID(input.KeyID)
		if err != nil {
			return nil, err
		}
		if service == nil {
			return nil, purchaseUnavailable()
		}
		code, err := service.RevealKey(ctx, authenticatedProfile(ctx), id)
		if err != nil {
			return nil, purchaseError(ctx, err)
		}
		output := &keyRevealOutput{}
		output.Body.Code = code
		return output, nil
	}, purchaseOperation(api, auth, "revealMyKey", "Reveal your purchased key", http.StatusNotFound))
}

func purchaseOperation(api huma.API, auth Authentication, id, summary string, extraErrors ...int) func(*huma.Operation) {
	return func(op *huma.Operation) {
		op.OperationID = id
		op.Summary = summary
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

func orderSummary(order orders.Order) OrderSummary {
	return OrderSummary{
		ID: order.ID.String(), Status: order.Status, CreatedAt: order.CreatedAt, TotalCents: order.TotalCents, Currency: "EUR",
	}
}

func parsePurchaseID(raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil || id == uuid.Nil {
		return uuid.Nil, huma.Error422UnprocessableEntity("A purchase ID must be a nonzero UUID")
	}
	return id, nil
}

func purchaseError(ctx context.Context, err error) error {
	switch {
	case errors.Is(err, orders.ErrNotFound):
		return huma.Error404NotFound("Purchase not found")
	case errors.Is(err, orders.ErrKeyUnavailable):
		return huma.Error503ServiceUnavailable("Purchased key is unavailable")
	default:
		slog.ErrorContext(ctx, "Account purchase operation failed", "error", err)
		return purchaseUnavailable()
	}
}

func purchaseUnavailable() error {
	return huma.Error503ServiceUnavailable("Purchase data is unavailable")
}
