package checkout

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/checkout/internal/checkoutsql"
	"eneba.local/monorepo/apps/api/internal/platform/payments"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Store) ProcessEvent(ctx context.Context, event payments.Event) error {
	if s.provider == nil {
		return ErrUnavailable
	}
	provider := s.provider.Name()
	recorded, err := s.queries.HasEvent(ctx, checkoutsql.HasEventParams{Provider: provider, EventID: event.ID})
	if err != nil || recorded {
		return err
	}
	known, err := s.queries.AttemptByIntent(ctx, checkoutsql.AttemptByIntentParams{
		PaymentProvider: &provider, PaymentIntentID: &event.IntentID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		// A sandbox can forward payments made by unrelated applications.
		return nil
	}
	if err != nil {
		return err
	}
	a := attempt(known)
	if a.Status != Pending && (a.Status == Completed || event.Type != payments.EventSucceeded) {
		_, err := s.queries.RecordEvent(ctx, eventRecord(provider, event))
		return err
	}
	intent, err := s.provider.GetIntent(ctx, event.IntentID)
	if err != nil {
		return err
	}
	if !matchesIntent(a, intent) {
		return ErrUnavailable
	}
	_, err = s.settle(ctx, a, intent, &event)
	return err
}

func (s *Store) Cancel(ctx context.Context, profileID, attemptID uuid.UUID) (Status, error) {
	a, err := s.owned(ctx, profileID, attemptID)
	if err != nil {
		return Status{}, err
	}
	if a.Status != Pending {
		return a.status(), nil
	}
	if s.provider == nil || s.provider.Name() != stringValue(a.PaymentProvider) {
		return Status{}, ErrUnavailable
	}
	if err := s.queries.RequestCancellation(ctx, attemptID); err != nil {
		return Status{}, err
	}
	a, err = s.owned(ctx, profileID, attemptID)
	if err != nil {
		return Status{}, err
	}
	return s.cancel(ctx, a)
}

func (s *Store) cancel(ctx context.Context, a attempt) (Status, error) {
	if a.Status != Pending {
		return a.status(), nil
	}
	if s.provider == nil || s.provider.Name() != stringValue(a.PaymentProvider) {
		return Status{}, ErrUnavailable
	}
	if a.PaymentIntentID == nil {
		return s.settle(ctx, a, payments.Intent{Status: payments.Canceled}, nil)
	}
	intent, err := s.providerIntent(ctx, a)
	if err != nil {
		return Status{}, err
	}
	if !matchesIntent(a, intent) {
		return Status{}, ErrUnavailable
	}
	if intent.Status != payments.Succeeded && intent.Status != payments.Canceled {
		intent, err = s.provider.CancelIntent(ctx, intent.ID, "checkout-cancel:"+a.ID.String())
		if err != nil {
			// Cancellation and an in-flight confirmation can race. Only release
			// inventory after observing a definitively canceled intent.
			intent, err = s.provider.GetIntent(ctx, *a.PaymentIntentID)
			if err != nil {
				return Status{}, err
			}
		}
		if !matchesIntent(a, intent) {
			return Status{}, ErrUnavailable
		}
	}
	return s.settle(ctx, a, intent, nil)
}

func (s *Store) FakeConfirm(ctx context.Context, profileID, attemptID uuid.UUID, outcome string) (Status, error) {
	fake, ok := s.provider.(*payments.Fake)
	if !ok {
		return Status{}, ErrNotFound
	}
	a, err := s.owned(ctx, profileID, attemptID)
	if err != nil {
		return Status{}, err
	}
	if a.Status != Pending {
		return a.status(), nil
	}
	if a.PaymentIntentID == nil || a.CancellationRequested || !s.now().Before(a.ReservationExpiresAt.Time) {
		return Status{}, ErrPending
	}
	if _, err := s.providerIntent(ctx, a); err != nil {
		return Status{}, err
	}
	event, err := fake.Confirm(ctx, *a.PaymentIntentID, outcome)
	if errors.Is(err, payments.ErrIntentNotConfirmable) {
		return s.Status(ctx, profileID, attemptID)
	}
	if err != nil {
		return Status{}, err
	}
	if err := s.ProcessEvent(ctx, event); err != nil {
		return Status{}, err
	}
	return s.Status(ctx, profileID, attemptID)
}

func (s *Store) settle(ctx context.Context, a attempt, intent payments.Intent, event *payments.Event) (Status, error) {
	var result Status
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		if _, err := q.LockProfile(ctx, a.ProfileID); err != nil {
			return err
		}
		if _, err := q.LockCart(ctx, a.CartID); err != nil {
			return err
		}
		locked, err := q.LockedAttempt(ctx, a.ID)
		if err != nil {
			return err
		}
		result = attempt(locked).status()
		if event != nil {
			inserted, err := q.RecordEvent(ctx, eventRecord(stringValue(locked.PaymentProvider), *event))
			if err != nil || inserted == 0 {
				return err
			}
		}
		if locked.Status != Pending {
			if intent.Status == payments.Succeeded && locked.Status != Completed {
				slog.ErrorContext(ctx, "Settled payment on terminal checkout requires reconciliation", "attempt_id", a.ID)
			}
			return nil
		}
		if stringValue(locked.PaymentIntentID) != intent.ID {
			return errIntentBound
		}
		switch intent.Status {
		case payments.Succeeded:
			if err := s.fulfill(ctx, tx, q, a); err != nil {
				return err
			}
			result.State = Completed
			result.Declined = false
			result.CancellationRequested = false
		case payments.Canceled:
			if err := s.release(ctx, tx, q, a); err != nil {
				return err
			}
			result.State = Cancelled
			result.Declined = false
			result.CancellationRequested = false
		case payments.RequiresPaymentMethod:
			if event != nil && event.Type == payments.EventPaymentFailed {
				if err := q.SetDeclined(ctx, a.ID); err != nil {
					return err
				}
				result.Declined = true
			}
		}
		return nil
	})
	return result, err
}

func (s *Store) fulfill(ctx context.Context, tx pgx.Tx, q *checkoutsql.Queries, a attempt) error {
	if err := q.SellReservedKeys(ctx, checkoutsql.SellReservedKeysParams{
		AttemptID: nullableID(a.ID), OrderID: a.OrderID,
	}); err != nil {
		return err
	}
	if err := s.transitions.MarkFulfilled(ctx, tx, a.OrderID); err != nil {
		return err
	}
	if err := q.CloseCart(ctx, a.CartID); err != nil {
		return err
	}
	if err := q.FinishAttempt(ctx, checkoutsql.FinishAttemptParams{AttemptID: a.ID, Status: Completed}); err != nil {
		return err
	}
	return q.QueueDelivery(ctx, checkoutsql.QueueDeliveryParams{OrderID: a.OrderID, ProfileID: a.ProfileID})
}

func (s *Store) release(ctx context.Context, tx pgx.Tx, q *checkoutsql.Queries, a attempt) error {
	if err := q.ReleaseReservedKeys(ctx, nullableID(a.ID)); err != nil {
		return err
	}
	if err := s.transitions.CancelPlaced(ctx, tx, a.OrderID); err != nil {
		return err
	}
	return q.FinishAttempt(ctx, checkoutsql.FinishAttemptParams{AttemptID: a.ID, Status: Cancelled})
}

func eventRecord(provider string, event payments.Event) checkoutsql.RecordEventParams {
	return checkoutsql.RecordEventParams{Provider: provider, EventID: event.ID,
		EventType: event.Type, PaymentIntentID: event.IntentID}
}

// Run reconciles expired leases and sends delivery notifications outside database transactions.
func (s *Store) Run(ctx context.Context, logger *slog.Logger) {
	if s.provider == nil {
		return
	}
	expiry := time.NewTicker(30 * time.Second)
	delivery := time.NewTicker(5 * time.Second)
	defer expiry.Stop()
	defer delivery.Stop()
	_ = s.ReconcileExpired(ctx, logger)
	for {
		select {
		case <-ctx.Done():
			return
		case <-expiry.C:
			_ = s.ReconcileExpired(ctx, logger)
		case <-delivery.C:
			if err := s.dispatch(ctx, true); err != nil && ctx.Err() == nil {
				logger.WarnContext(ctx, "Could not dispatch order delivery notification")
			}
		}
	}
}

// ReconcileExpired processes one batch of due attempts using the same payment
// cancellation, order locks, and inventory transitions as a shopper cancellation.
func (s *Store) ReconcileExpired(ctx context.Context, logger *slog.Logger) error {
	if s.provider == nil {
		return nil
	}
	provider := s.provider.Name()
	due, err := s.queries.DueAttempts(ctx, &provider)
	if err != nil {
		if ctx.Err() == nil {
			logger.WarnContext(ctx, "Could not read expired checkouts")
		}
		return err
	}
	var result error
	for _, row := range due {
		if err := ctx.Err(); err != nil {
			return errors.Join(result, err)
		}
		if _, err := s.Cancel(ctx, row.ProfileID, row.ID); err != nil {
			result = errors.Join(result, err)
			if ctx.Err() == nil {
				logger.WarnContext(ctx, "Could not reconcile expired checkout", "attempt_id", row.ID)
			}
		}
	}
	return result
}

// DispatchDeliveries sends one batch from the order outbox. A failed send
// retains its retry lease while other ready orders can still be dispatched.
func (s *Store) DispatchDeliveries(ctx context.Context) error {
	return s.dispatch(ctx, false)
}

func (s *Store) dispatch(ctx context.Context, stopOnFailure bool) error {
	if s.provider == nil || s.delivery == nil {
		return nil
	}
	var result error
	for range 16 {
		job, err := s.queries.ClaimDelivery(ctx)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return errors.Join(result, err)
		}
		if err := s.deliver(ctx, job); err != nil {
			result = errors.Join(result, err)
			if stopOnFailure || ctx.Err() != nil {
				break
			}
		}
	}
	return result
}

func (s *Store) deliver(ctx context.Context, job checkoutsql.ClaimDeliveryRow) error {
	if err := s.delivery.SendOrderDelivered(ctx, job.Recipient, job.OrderID.String()); err != nil {
		return fmt.Errorf("send delivery notification: %w", err)
	}
	return s.queries.MarkDelivered(ctx, job.OrderID)
}
