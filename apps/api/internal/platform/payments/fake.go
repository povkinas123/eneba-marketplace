package payments

import (
	"context"
	"strconv"
	"sync"
)

const (
	FakeSucceeded = "succeeded"
	FakeDeclined  = "declined"
)

type fakeIntent struct {
	request    IntentRequest
	status     Status
	generation int
}

func (f fakeIntent) id() string {
	return "fake_pi_" + f.request.AttemptID
}

func (f fakeIntent) intent() Intent {
	var received int64
	if f.status == Succeeded {
		received = f.request.Amount
	}
	return Intent{
		ID:             f.id(),
		AttemptID:      f.request.AttemptID,
		Amount:         f.request.Amount,
		AmountReceived: received,
		Currency:       f.request.Currency,
		Status:         f.status,
	}
}

func (f fakeIntent) event() Event {
	eventType := EventPaymentFailed
	if f.status == Succeeded {
		eventType = EventSucceeded
	}
	return Event{
		ID:       "fake_evt_" + f.id() + "_" + strconv.Itoa(f.generation),
		Type:     eventType,
		IntentID: f.id(),
	}
}

type fakeStore interface {
	create(context.Context, fakeIntent) (fakeIntent, error)
	get(context.Context, string) (fakeIntent, error)
	update(context.Context, string, func(fakeIntent) (fakeIntent, error)) (fakeIntent, error)
}

// Fake is a local-only sandbox provider with the same intent lifecycle used by
// the Stripe adapter. The persistent constructor is used by the running API.
type Fake struct {
	store fakeStore
}

// NewFake supplies an in-memory provider for isolated tests.
func NewFake() *Fake {
	return &Fake{store: &memoryFakeStore{
		intents: make(map[string]fakeIntent),
		keys:    make(map[string]string),
	}}
}

func (*Fake) Name() string {
	return FakeName
}

func (f *Fake) CreateIntent(ctx context.Context, request IntentRequest) (Intent, error) {
	if !validRequest(request) {
		return Intent{}, ErrInvalidIntentRequest
	}
	entry, err := f.store.create(ctx, fakeIntent{request: request, status: RequiresPaymentMethod})
	return fakeIntentResult(entry, err)
}

func (f *Fake) GetIntent(ctx context.Context, id string) (Intent, error) {
	entry, err := f.store.get(ctx, id)
	return fakeIntentResult(entry, err)
}

func (f *Fake) CancelIntent(ctx context.Context, id, key string) (Intent, error) {
	if key == "" {
		return Intent{}, ErrInvalidIntentRequest
	}
	entry, err := f.store.update(ctx, id, func(entry fakeIntent) (fakeIntent, error) {
		if entry.status == Succeeded {
			return fakeIntent{}, ErrIntentNotCancelable
		}
		entry.status = Canceled
		return entry, nil
	})
	return fakeIntentResult(entry, err)
}

// Confirm simulates a provider capture or decline for the local test form.
func (f *Fake) Confirm(ctx context.Context, id, outcome string) (Event, error) {
	if outcome != FakeSucceeded && outcome != FakeDeclined {
		return Event{}, ErrInvalidIntentRequest
	}
	entry, err := f.store.update(ctx, id, func(entry fakeIntent) (fakeIntent, error) {
		switch {
		case entry.status == Succeeded && outcome == FakeSucceeded:
			return entry, nil
		case entry.status != RequiresPaymentMethod:
			return fakeIntent{}, ErrIntentNotConfirmable
		}
		if outcome == FakeSucceeded {
			entry.status = Succeeded
		}
		entry.generation++
		return entry, nil
	})
	if err != nil {
		return Event{}, err
	}
	return entry.event(), nil
}

func fakeIntentResult(entry fakeIntent, err error) (Intent, error) {
	if err != nil {
		return Intent{}, err
	}
	return entry.intent(), nil
}

type memoryFakeStore struct {
	mu      sync.Mutex
	intents map[string]fakeIntent
	keys    map[string]string
}

func (s *memoryFakeStore) create(ctx context.Context, next fakeIntent) (fakeIntent, error) {
	if err := ctx.Err(); err != nil {
		return fakeIntent{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	id := next.id()
	if existingID, present := s.keys[next.request.IdempotencyKey]; present && existingID != id {
		return fakeIntent{}, ErrInvalidIntentRequest
	}
	if existing, present := s.intents[id]; present {
		if existing.request != next.request {
			return fakeIntent{}, ErrInvalidIntentRequest
		}
		return existing, nil
	}
	s.intents[id] = next
	s.keys[next.request.IdempotencyKey] = id
	return next, nil
}

func (s *memoryFakeStore) get(ctx context.Context, id string) (fakeIntent, error) {
	if err := ctx.Err(); err != nil {
		return fakeIntent{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entry, present := s.intents[id]
	if !present {
		return fakeIntent{}, ErrIntentNotFound
	}
	return entry, nil
}

func (s *memoryFakeStore) update(ctx context.Context, id string, apply func(fakeIntent) (fakeIntent, error)) (fakeIntent, error) {
	if err := ctx.Err(); err != nil {
		return fakeIntent{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	current, present := s.intents[id]
	if !present {
		return fakeIntent{}, ErrIntentNotFound
	}
	next, err := apply(current)
	if err != nil {
		return fakeIntent{}, err
	}
	s.intents[id] = next
	return next, nil
}
