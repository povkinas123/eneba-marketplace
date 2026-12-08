package checkout

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/checkout/internal/checkoutsql"
	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"eneba.local/monorepo/apps/api/internal/platform/payments"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound    = errors.New("checkout not found")
	ErrChanged     = errors.New("the cart changed; review the current prices before paying")
	ErrPending     = errors.New("a payment is already pending for your cart")
	ErrStock       = errors.New("some keys are no longer available")
	ErrAmount      = errors.New("the cart total is outside the supported EUR payment range")
	ErrUnavailable = errors.New("checkout is unavailable")
	errIntentBound = errors.New("a payment intent was attached concurrently")
)

const (
	Pending   = "pending"
	Completed = "completed"
	Cancelled = "cancelled"
)

type Entry struct {
	OfferID        uuid.UUID
	Quantity       int32
	UnitPriceCents int64
}

type Line struct {
	Entry
	ProductName string
	SellerName  string
}

type Status struct {
	AttemptID             uuid.UUID
	OrderID               uuid.UUID
	State                 string
	ExpiresAt             time.Time
	Declined              bool
	CancellationRequested bool
}

type Quote struct {
	Lines       []Line
	TotalCents  int64
	Unavailable bool
	Provider    string
	Attempt     *Status
}

type StartResult struct {
	Status
	ClientSecret string
}

type OrderTransition func(context.Context, pgx.Tx, uuid.UUID) error

type Transitions struct {
	MarkFulfilled OrderTransition
	CancelPlaced  OrderTransition
}

type DeliverySender interface {
	SendOrderDelivered(ctx context.Context, to, orderID string) error
}

type Store struct {
	pool        *pgxpool.Pool
	queries     *checkoutsql.Queries
	provider    payments.PaymentProvider
	cipher      *keycipher.Cipher
	transitions Transitions
	delivery    DeliverySender
	now         func() time.Time
}

func NewStore(pool *pgxpool.Pool, provider payments.PaymentProvider, cipher *keycipher.Cipher, transitions Transitions, delivery DeliverySender) *Store {
	return &Store{
		pool: pool, queries: checkoutsql.New(pool), provider: provider,
		cipher: cipher, transitions: transitions, delivery: delivery, now: time.Now,
	}
}

type attempt checkoutsql.OwnedAttemptRow

func (a attempt) status() Status {
	return Status{AttemptID: a.ID, OrderID: a.OrderID, State: a.Status,
		ExpiresAt: a.ReservationExpiresAt.Time, Declined: a.PaymentDeclined && a.Status == Pending,
		CancellationRequested: a.CancellationRequested && a.Status == Pending}
}

func (s *Store) Current(ctx context.Context, profileID uuid.UUID) (Quote, error) {
	if s.provider == nil || s.cipher == nil {
		return Quote{}, ErrUnavailable
	}
	quote := Quote{Lines: []Line{}, Provider: s.provider.Name()}
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		pending, err := q.CurrentAttempt(ctx, profileID)
		if err == nil {
			rows, err := q.SnapshotLines(ctx, pending.OrderID)
			if err != nil {
				return err
			}
			for _, row := range rows {
				quote.Lines = append(quote.Lines, Line{
					Entry:       Entry{OfferID: row.OfferID, Quantity: row.Quantity, UnitPriceCents: row.UnitPriceCents},
					ProductName: row.ProductName, SellerName: row.SellerName,
				})
			}
			state := attempt(pending).status()
			quote.Attempt = &state
			quote.TotalCents = pending.TotalCents
			quote.Unavailable = pending.CancellationRequested || stringValue(pending.PaymentProvider) != quote.Provider
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		rows, err := q.CurrentLines(ctx, nullableID(profileID))
		if err != nil {
			return err
		}
		for _, row := range rows {
			quote.Lines = append(quote.Lines, Line{
				Entry:       Entry{OfferID: row.OfferID, Quantity: row.Quantity, UnitPriceCents: row.PriceCents},
				ProductName: row.ProductName, SellerName: row.SellerName,
			})
			quote.Unavailable = quote.Unavailable || !row.Available
			if !addPrice(&quote.TotalCents, row.PriceCents, row.Quantity) {
				quote.Unavailable = true
			}
		}
		quote.Unavailable = quote.Unavailable || !validAmount(quote.TotalCents)
		return nil
	})
	return quote, err
}

func (s *Store) Status(ctx context.Context, profileID, attemptID uuid.UUID) (Status, error) {
	row, err := s.owned(ctx, profileID, attemptID)
	return row.status(), err
}

func (s *Store) owned(ctx context.Context, profileID, attemptID uuid.UUID) (attempt, error) {
	row, err := s.queries.OwnedAttempt(ctx, checkoutsql.OwnedAttemptParams{ProfileID: profileID, AttemptID: attemptID})
	if errors.Is(err, pgx.ErrNoRows) {
		return attempt{}, ErrNotFound
	}
	return attempt(row), err
}

func (s *Store) Start(ctx context.Context, profileID, idempotencyKey uuid.UUID, reviewed []Entry) (StartResult, error) {
	if s.provider == nil || s.cipher == nil {
		return StartResult{}, ErrUnavailable
	}
	reviewed = slices.Clone(reviewed)
	slices.SortFunc(reviewed, func(a, b Entry) int { return bytes.Compare(a.OfferID[:], b.OfferID[:]) })
	fingerprint := entryFingerprint(reviewed)
	reserved, err := s.reserve(ctx, profileID, idempotencyKey, reviewed, fingerprint)
	if err != nil {
		return StartResult{}, err
	}
	result := StartResult{Status: reserved.status()}
	if reserved.Status != Pending {
		return result, nil
	}
	if reserved.CancellationRequested || !s.now().Before(result.ExpiresAt) {
		return StartResult{}, ErrPending
	}
	intent, err := s.providerIntent(ctx, reserved)
	if err != nil {
		// If another request or the ticker closes the attempt, callers may review again.
		return StartResult{}, err
	}
	if !matchesIntent(reserved, intent) {
		return StartResult{}, ErrUnavailable
	}
	bound, err := s.queries.BindIntent(ctx, checkoutsql.BindIntentParams{AttemptID: reserved.ID, IntentID: &intent.ID})
	if err != nil {
		return StartResult{}, err
	}
	if bound != 1 {
		// No client secret has been exposed for an intent created after expiry.
		if reserved.PaymentIntentID == nil {
			latest, readErr := s.owned(ctx, reserved.ProfileID, reserved.ID)
			if readErr == nil && latest.PaymentIntentID == nil && (latest.CancellationRequested || latest.Status != Pending || !s.now().Before(latest.ReservationExpiresAt.Time)) {
				_, _ = s.provider.CancelIntent(ctx, intent.ID, "checkout-cancel:"+reserved.ID.String())
			}
		}
		return StartResult{}, ErrPending
	}
	// The provider may already have moved beyond confirmation during a replay.
	switch intent.Status {
	case payments.RequiresPaymentMethod, payments.RequiresConfirmation, payments.RequiresAction:
		result.ClientSecret = intent.ClientSecret
	}
	return result, nil
}

func (s *Store) reserve(ctx context.Context, profileID, idempotencyKey uuid.UUID, reviewed []Entry, fingerprint [32]byte) (attempt, error) {
	var reserved attempt
	provider := s.provider.Name()
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)
		if _, err := q.LockProfile(ctx, profileID); err != nil {
			return err
		}
		replay, err := q.ReplayAttempt(ctx, checkoutsql.ReplayAttemptParams{
			ProfileID: profileID, IdempotencyKey: idempotencyKey.String(),
		})
		if err == nil {
			reserved = attempt(replay)
			return matchReplay(reserved, provider, fingerprint)
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		current, err := q.CurrentAttempt(ctx, profileID)
		if err == nil {
			reserved = attempt(current)
			return ErrPending
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		cartID, err := q.LockActiveCart(ctx, nullableID(profileID))
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrChanged
		}
		if err != nil {
			return err
		}
		lines, err := q.LockedLines(ctx, cartID)
		if err != nil {
			return err
		}
		total, err := reviewedTotal(lines, reviewed)
		if err != nil {
			return err
		}
		pending, err := q.CreateAttempt(ctx, checkoutsql.CreateAttemptParams{
			CartID: cartID, ProfileID: profileID, IdempotencyKey: idempotencyKey.String(),
			PaymentProvider: &provider, RequestFingerprint: fingerprint[:],
		})
		if err != nil {
			return err
		}
		orderID, err := q.CreateOrder(ctx, checkoutsql.CreateOrderParams{AttemptID: pending.ID, TotalCents: total})
		if err != nil {
			return err
		}
		for _, line := range lines {
			if err := s.reserveLine(ctx, q, pending, orderID, line); err != nil {
				return err
			}
		}
		reserved = attempt{
			ID: pending.ID, ProfileID: profileID, CartID: cartID, OrderID: orderID,
			Status: Pending, PaymentProvider: &provider, RequestFingerprint: fingerprint[:],
			ReservationExpiresAt: pending.ReservationExpiresAt, TotalCents: total,
		}
		return nil
	})
	return reserved, err
}

func (s *Store) reserveLine(ctx context.Context, q *checkoutsql.Queries, pending checkoutsql.CreateAttemptRow, orderID uuid.UUID, line checkoutsql.LockedLinesRow) error {
	keys, err := q.LockAvailableKeys(ctx, checkoutsql.LockAvailableKeysParams{OfferID: line.OfferID, Quantity: line.Quantity})
	if err != nil {
		return err
	}
	if len(keys) != int(line.Quantity) {
		return ErrStock
	}
	ids := make([]uuid.UUID, 0, len(keys))
	for _, key := range keys {
		if _, err := s.cipher.Open(key.ID, key.Ciphertext); err != nil {
			return ErrStock
		}
		ids = append(ids, key.ID)
	}
	count, err := q.ReserveKeys(ctx, checkoutsql.ReserveKeysParams{
		AttemptID: nullableID(pending.ID), ExpiresAt: pending.ReservationExpiresAt, KeyIds: ids,
	})
	if err != nil {
		return err
	}
	if count != int64(line.Quantity) {
		return ErrStock
	}
	return q.CreateItem(ctx, checkoutsql.CreateItemParams{
		OrderID: orderID, OfferID: line.OfferID, ProductName: line.ProductName, SellerName: line.SellerName,
		Quantity: line.Quantity, UnitPriceCents: line.PriceCents,
	})
}

func reviewedTotal(lines []checkoutsql.LockedLinesRow, reviewed []Entry) (int64, error) {
	if len(lines) == 0 || len(lines) != len(reviewed) {
		return 0, ErrChanged
	}
	var total int64
	for i, line := range lines {
		if (Entry{OfferID: line.OfferID, Quantity: line.Quantity, UnitPriceCents: line.PriceCents}) != reviewed[i] {
			return 0, ErrChanged
		}
		if !line.Available {
			return 0, ErrStock
		}
		if !addPrice(&total, line.PriceCents, line.Quantity) {
			return 0, ErrAmount
		}
	}
	if !validAmount(total) {
		return 0, ErrAmount
	}
	return total, nil
}

func addPrice(total *int64, price int64, quantity int32) bool {
	if quantity <= 0 || price < 0 || price > (payments.MaxAmount-*total)/int64(quantity) {
		return false
	}
	*total += price * int64(quantity)
	return true
}

func validAmount(amount int64) bool {
	return amount >= payments.MinAmount && amount <= payments.MaxAmount
}

func matchReplay(a attempt, provider string, fingerprint [32]byte) error {
	if stringValue(a.PaymentProvider) != provider || !bytes.Equal(a.RequestFingerprint, fingerprint[:]) {
		return ErrChanged
	}
	return nil
}

func entryFingerprint(lines []Entry) [32]byte {
	encoded := make([]byte, 0, len(lines)*28)
	for _, line := range lines {
		encoded = append(encoded, line.OfferID[:]...)
		encoded = binary.BigEndian.AppendUint32(encoded, uint32(line.Quantity))
		encoded = binary.BigEndian.AppendUint64(encoded, uint64(line.UnitPriceCents))
	}
	return sha256.Sum256(encoded)
}

func (s *Store) providerIntent(ctx context.Context, a attempt) (payments.Intent, error) {
	if s.provider == nil || s.provider.Name() != stringValue(a.PaymentProvider) {
		return payments.Intent{}, ErrUnavailable
	}
	if a.PaymentIntentID != nil {
		return s.provider.GetIntent(ctx, *a.PaymentIntentID)
	}
	intent, err := s.provider.CreateIntent(ctx, payments.IntentRequest{
		AttemptID: a.ID.String(), Amount: a.TotalCents, Currency: payments.EUR, IdempotencyKey: "checkout:" + a.ID.String(),
	})
	if err != nil {
		return payments.Intent{}, fmt.Errorf("prepare payment intent: %w", err)
	}
	return intent, nil
}

func matchesIntent(a attempt, p payments.Intent) bool {
	return p.ID != "" && (a.PaymentIntentID == nil || *a.PaymentIntentID == p.ID) &&
		p.AttemptID == a.ID.String() && p.Currency == payments.EUR && p.Amount == a.TotalCents &&
		(p.Status != payments.Succeeded || p.AmountReceived == a.TotalCents)
}

func stringValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func nullableID(value uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: value, Valid: true}
}
