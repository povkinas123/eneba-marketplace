package cart

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"eneba.local/monorepo/apps/api/internal/features/cart/internal/cartsql"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrProfileNotFound = errors.New("cart profile not found")
	ErrOfferNotFound   = errors.New("cart offer not found")
	ErrCartLimit       = errors.New("cart quantity or line count limit exceeded")
	ErrCheckoutPending = errors.New("a payment is pending for your cart")
)

type Store struct {
	queries *cartsql.Queries
	pool    *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{queries: cartsql.New(pool), pool: pool}
}

func (s *Store) Selections(ctx context.Context, profileID uuid.UUID) ([]Selection, error) {
	return listSelections(ctx, s.queries, profileID)
}

func listSelections(ctx context.Context, queries *cartsql.Queries, profileID uuid.UUID) ([]Selection, error) {
	rows, err := queries.ListActiveCartItems(ctx, profileID)
	if err != nil {
		return nil, fmt.Errorf("list active cart selections: %w", err)
	}
	selections := make([]Selection, 0, len(rows))
	for _, row := range rows {
		selections = append(selections, Selection(row))
	}
	return selections, nil
}

func (s *Store) AddItem(ctx context.Context, profileID uuid.UUID, selection Selection) ([]Selection, error) {
	return s.setItem(ctx, profileID, selection, true)
}

func (s *Store) UpdateItem(ctx context.Context, profileID uuid.UUID, selection Selection) ([]Selection, error) {
	return s.setItem(ctx, profileID, selection, false)
}

func (s *Store) setItem(ctx context.Context, profileID uuid.UUID, selection Selection, additive bool) ([]Selection, error) {
	if !validSelection(selection) {
		return nil, ErrInvalidSelection
	}
	return s.change(ctx, profileID, func(queries *cartsql.Queries) error {
		availableOffer, err := queries.ActiveOfferExists(ctx, selection.OfferID)
		if err != nil {
			return fmt.Errorf("look up cart offer: %w", err)
		}
		if !availableOffer {
			return ErrOfferNotFound
		}
		if err := queries.EnsureActiveCart(ctx, profileID); err != nil {
			return fmt.Errorf("get or create active cart: %w", err)
		}
		cartID, err := queries.LockActiveCart(ctx, profileID)
		if err != nil {
			return fmt.Errorf("lock active cart: %w", err)
		}
		items, err := listSelections(ctx, queries, profileID)
		if err != nil {
			return err
		}
		index := slices.IndexFunc(items, func(item Selection) bool { return item.OfferID == selection.OfferID })
		if index == -1 && len(items) >= MaxLines {
			return ErrCartLimit
		}
		quantity := selection.Quantity
		if additive && index >= 0 {
			if items[index].Quantity > MaxQuantity-quantity {
				return ErrCartLimit
			}
			quantity += items[index].Quantity
		}
		if err := queries.SetCartItem(ctx, cartsql.SetCartItemParams{
			CartID: cartID, OfferID: selection.OfferID, Quantity: quantity,
		}); err != nil {
			return fmt.Errorf("save cart selection: %w", err)
		}
		return nil
	})
}

func (s *Store) RemoveItem(ctx context.Context, profileID, offerID uuid.UUID) ([]Selection, error) {
	if offerID == uuid.Nil {
		return nil, ErrInvalidSelection
	}
	return s.change(ctx, profileID, func(queries *cartsql.Queries) error {
		cartID, err := queries.LockActiveCart(ctx, profileID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock active cart: %w", err)
		}
		if err := queries.RemoveCartItem(ctx, cartsql.RemoveCartItemParams{CartID: cartID, OfferID: offerID}); err != nil {
			return fmt.Errorf("remove cart selection: %w", err)
		}
		return nil
	})
}

func (s *Store) change(ctx context.Context, profileID uuid.UUID, mutate func(*cartsql.Queries) error) ([]Selection, error) {
	var selections []Selection
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		// Serialize first adds and quantity changes, including when a cart does not exist yet.
		_, err := queries.LockProfile(ctx, profileID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrProfileNotFound
		}
		if err != nil {
			return fmt.Errorf("lock cart profile: %w", err)
		}
		pending, err := queries.HasPendingCheckout(ctx, profileID)
		if err != nil {
			return err
		}
		if pending {
			return ErrCheckoutPending
		}
		if err := mutate(queries); err != nil {
			return err
		}
		selections, err = listSelections(ctx, queries, profileID)
		return err
	})
	return selections, err
}
