package orders

import (
	"context"
	"errors"
	"fmt"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/orders/internal/orderssql"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound       = errors.New("account purchase not found")
	ErrKeyUnavailable = errors.New("purchase key is unavailable")
	errInvalidPage    = errors.New("invalid purchase page")
)

type Order struct {
	ID         uuid.UUID
	Status     Status
	CreatedAt  time.Time
	TotalCents int64
}

type Item struct {
	ID             uuid.UUID
	ProductName    string
	SellerName     string
	Quantity       int32
	UnitPriceCents int64
	KeyIDs         []uuid.UUID
}

type Detail struct {
	Order
	Items []Item
}

type PurchasedKey struct {
	ID          uuid.UUID
	OrderID     uuid.UUID
	OrderItemID uuid.UUID
	ProductName string
	SellerName  string
	PurchasedAt time.Time
}

type Page[T any] struct {
	Entries []T
	Total   int64
}

type Store struct {
	pool    *pgxpool.Pool
	queries *orderssql.Queries
	cipher  *keycipher.Cipher
}

func NewStore(pool *pgxpool.Pool, cipher *keycipher.Cipher) *Store {
	return &Store{pool: pool, queries: orderssql.New(pool), cipher: cipher}
}

var readSnapshot = pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}

func (s *Store) ListOrders(ctx context.Context, profileID uuid.UUID, page, size int32) (Page[Order], error) {
	if page < 1 || size < 1 || size > 100 {
		return Page[Order]{}, errInvalidPage
	}
	result := Page[Order]{Entries: []Order{}}
	err := pgx.BeginTxFunc(ctx, s.pool, readSnapshot, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		total, err := q.CountOwnedOrders(ctx, profileID)
		if err != nil {
			return fmt.Errorf("count owned orders: %w", err)
		}
		result.Total = total
		offset := (int64(page) - 1) * int64(size)
		if offset >= total {
			return nil
		}
		rows, err := q.ListOwnedOrders(ctx, orderssql.ListOwnedOrdersParams{
			ProfileID: profileID, PageOffset: offset, PageSize: size,
		})
		if err != nil {
			return fmt.Errorf("list owned orders: %w", err)
		}
		for _, row := range rows {
			result.Entries = append(result.Entries, Order{
				ID: row.ID, Status: Status(row.Status), CreatedAt: row.CreatedAt.Time, TotalCents: row.TotalCents,
			})
		}
		return nil
	})
	return result, err
}

func (s *Store) GetOrder(ctx context.Context, profileID, orderID uuid.UUID) (Detail, error) {
	var detail Detail
	err := pgx.BeginTxFunc(ctx, s.pool, readSnapshot, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		row, err := q.GetOwnedOrder(ctx, orderssql.GetOwnedOrderParams{ProfileID: profileID, OrderID: orderID})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read owned order: %w", err)
		}
		items, err := q.ListOwnedOrderItems(ctx, orderssql.ListOwnedOrderItemsParams{ProfileID: profileID, OrderID: orderID})
		if err != nil {
			return fmt.Errorf("read owned order lines: %w", err)
		}
		keys, err := q.ListOwnedOrderKeys(ctx, orderssql.ListOwnedOrderKeysParams{ProfileID: profileID, OrderID: orderID})
		if err != nil {
			return fmt.Errorf("read owned order key metadata: %w", err)
		}
		keysByItem := make(map[uuid.UUID][]uuid.UUID, len(items))
		for _, key := range keys {
			keysByItem[key.OrderItemID] = append(keysByItem[key.OrderItemID], key.ID)
		}
		detail = Detail{
			Order: Order{ID: row.ID, Status: Status(row.Status), CreatedAt: row.CreatedAt.Time, TotalCents: row.TotalCents},
			Items: make([]Item, 0, len(items)),
		}
		for _, item := range items {
			detail.Items = append(detail.Items, Item{
				ID: item.ID, ProductName: item.ProductName, SellerName: item.SellerName,
				Quantity: item.Quantity, UnitPriceCents: item.UnitPriceCents, KeyIDs: keysByItem[item.ID],
			})
		}
		return nil
	})
	return detail, err
}

func (s *Store) ListKeys(ctx context.Context, profileID uuid.UUID, page, size int32) (Page[PurchasedKey], error) {
	if page < 1 || size < 1 || size > 100 {
		return Page[PurchasedKey]{}, errInvalidPage
	}
	result := Page[PurchasedKey]{Entries: []PurchasedKey{}}
	err := pgx.BeginTxFunc(ctx, s.pool, readSnapshot, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		total, err := q.CountOwnedKeys(ctx, profileID)
		if err != nil {
			return fmt.Errorf("count owned keys: %w", err)
		}
		result.Total = total
		offset := (int64(page) - 1) * int64(size)
		if offset >= total {
			return nil
		}
		rows, err := q.ListOwnedKeys(ctx, orderssql.ListOwnedKeysParams{
			ProfileID: profileID, PageOffset: offset, PageSize: size,
		})
		if err != nil {
			return fmt.Errorf("list owned keys: %w", err)
		}
		for _, row := range rows {
			result.Entries = append(result.Entries, PurchasedKey{
				ID: row.ID, OrderID: row.OrderID, OrderItemID: row.OrderItemID,
				ProductName: row.ProductName, SellerName: row.SellerName, PurchasedAt: row.PurchasedAt.Time,
			})
		}
		return nil
	})
	return result, err
}

func (s *Store) RevealKey(ctx context.Context, profileID, keyID uuid.UUID) (string, error) {
	var code string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		row, err := q.LockOwnedKeyForReveal(ctx, orderssql.LockOwnedKeyForRevealParams{ProfileID: profileID, KeyID: keyID})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("read owned key for reveal: %w", err)
		}
		if s.cipher == nil {
			return ErrKeyUnavailable
		}
		code, err = s.cipher.Open(keyID, row.Ciphertext)
		if err != nil {
			return ErrKeyUnavailable
		}
		if err := q.RecordKeyReveal(ctx, orderssql.RecordKeyRevealParams{
			ProfileID: profileID, OrderID: row.OrderID, KeyID: keyID,
		}); err != nil {
			return fmt.Errorf("audit order key reveal: %w", err)
		}
		return nil
	})
	if err != nil {
		return "", err
	}
	return code, nil
}
