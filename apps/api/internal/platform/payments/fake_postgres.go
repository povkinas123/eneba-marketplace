package payments

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// NewPersistentFake stores simulated provider state independently of checkout
// settlement, so a failed settlement can safely resume after an API restart.
func NewPersistentFake(pool *pgxpool.Pool) *Fake {
	return &Fake{store: &postgresFakeStore{pool: pool}}
}

type postgresFakeStore struct {
	pool *pgxpool.Pool
}

const readFakeIntent = `
SELECT attempt_id::text, idempotency_key, amount_cents, currency, status, generation
FROM checkout.fake_intents
WHERE intent_id = $1`

func (s *postgresFakeStore) create(ctx context.Context, next fakeIntent) (fakeIntent, error) {
	inserted, err := s.pool.Exec(ctx, `
INSERT INTO checkout.fake_intents (intent_id, attempt_id, idempotency_key, amount_cents, currency, status, generation)
VALUES ($1, $2::text::uuid, $3, $4, $5, $6, $7)
ON CONFLICT DO NOTHING`, next.id(), next.request.AttemptID, next.request.IdempotencyKey,
		next.request.Amount, next.request.Currency, next.status, next.generation)
	if err != nil {
		return fakeIntent{}, ErrProviderUnavailable
	}
	if inserted.RowsAffected() == 1 {
		return next, nil
	}

	existing, err := s.get(ctx, next.id())
	if errors.Is(err, ErrIntentNotFound) || (err == nil && existing.request != next.request) {
		return fakeIntent{}, ErrInvalidIntentRequest
	}
	return existing, err
}

func (s *postgresFakeStore) get(ctx context.Context, id string) (fakeIntent, error) {
	return scanFakeIntent(s.pool.QueryRow(ctx, readFakeIntent, id))
}

func (s *postgresFakeStore) update(ctx context.Context, id string, apply func(fakeIntent) (fakeIntent, error)) (fakeIntent, error) {
	var next fakeIntent
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		current, err := scanFakeIntent(tx.QueryRow(ctx, readFakeIntent+" FOR UPDATE", id))
		if err != nil {
			return err
		}

		next, err = apply(current)
		if err != nil || next == current {
			return err
		}

		_, err = tx.Exec(ctx, `
UPDATE checkout.fake_intents SET status = $2, generation = $3 WHERE intent_id = $1`, id, next.status, next.generation)
		return err
	})
	if err != nil {
		if errors.Is(err, ErrIntentNotFound) || errors.Is(err, ErrIntentNotCancelable) || errors.Is(err, ErrIntentNotConfirmable) {
			return fakeIntent{}, err
		}
		return fakeIntent{}, ErrProviderUnavailable
	}
	return next, nil
}

func scanFakeIntent(row pgx.Row) (fakeIntent, error) {
	var entry fakeIntent
	err := row.Scan(&entry.request.AttemptID, &entry.request.IdempotencyKey, &entry.request.Amount,
		&entry.request.Currency, &entry.status, &entry.generation)
	if errors.Is(err, pgx.ErrNoRows) {
		return fakeIntent{}, ErrIntentNotFound
	}
	if err != nil {
		return fakeIntent{}, ErrProviderUnavailable
	}
	return entry, nil
}
