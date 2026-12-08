package orders

import (
	"context"
	"errors"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/orders/internal/orderssql"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Status string

const (
	Placed    Status = "placed"
	Fulfilled Status = "fulfilled"
	Cancelled Status = "cancelled"
)

var (
	ErrInvalidTransition = errors.New("invalid order state transition")
	ErrIncompleteKeys    = errors.New("order is missing its exact sold key allocation")
	ErrOrderHasSoldKeys  = errors.New("order has sold keys")
)

func (status Status) CanTransitionTo(next Status) bool {
	return status == Placed && (next == Fulfilled || next == Cancelled)
}

// MarkFulfilled completes an order inside the caller's key allocation transaction.
func (s *Store) MarkFulfilled(ctx context.Context, tx pgx.Tx, orderID uuid.UUID) error {
	return s.transition(ctx, tx, orderID, Fulfilled)
}

// CancelPlaced cancels an order inside the caller's reservation release transaction.
func (s *Store) CancelPlaced(ctx context.Context, tx pgx.Tx, orderID uuid.UUID) error {
	return s.transition(ctx, tx, orderID, Cancelled)
}

func (s *Store) transition(ctx context.Context, tx pgx.Tx, orderID uuid.UUID, next Status) error {
	q := s.queries.WithTx(tx)
	current, err := q.LockOrderStatus(ctx, orderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock order state: %w", err)
	}
	if !Status(current).CanTransitionTo(next) {
		return ErrInvalidTransition
	}
	if next == Fulfilled {
		complete, err := q.OrderHasCompleteAllocation(ctx, orderID)
		if err != nil {
			return fmt.Errorf("check order key allocation: %w", err)
		}
		if complete == nil || !*complete {
			return ErrIncompleteKeys
		}
	} else {
		hasSoldKeys, err := q.OrderHasSoldKeys(ctx, orderID)
		if err != nil {
			return fmt.Errorf("check sold order keys: %w", err)
		}
		if hasSoldKeys {
			return ErrOrderHasSoldKeys
		}
	}
	updated, err := q.UpdateOrderStatus(ctx, orderssql.UpdateOrderStatusParams{
		OrderID: orderID, NextStatus: string(next),
	})
	if err != nil {
		return fmt.Errorf("update order state: %w", err)
	}
	if updated != 1 {
		return ErrInvalidTransition
	}
	return nil
}
