package cart

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"

	"eneba.local/monorepo/apps/api/internal/features/cart/internal/cartsql"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrGuestMergeConflict = errors.New("this guest cart already merged with different selections")

func (s *Store) MergeGuest(ctx context.Context, profileID, guestID uuid.UUID, lines []Selection) ([]Selection, error) {
	if guestID == uuid.Nil || len(lines) == 0 || len(lines) > MaxLines {
		return nil, ErrInvalidSelection
	}
	ids := make([]uuid.UUID, 0, len(lines))
	seen := make(map[uuid.UUID]bool, len(lines))
	for _, line := range lines {
		if !validSelection(line) || seen[line.OfferID] {
			return nil, ErrInvalidSelection
		}
		seen[line.OfferID] = true
		ids = append(ids, line.OfferID)
	}
	fingerprint := selectionFingerprint(lines)
	return s.change(ctx, profileID, func(queries *cartsql.Queries) error {
		previous, err := queries.GetGuestMergeFingerprint(ctx, cartsql.GetGuestMergeFingerprintParams{
			ProfileID: profileID, GuestCartID: guestID,
		})
		switch {
		case err == nil && bytes.Equal(previous, fingerprint[:]):
			return nil
		case err == nil:
			return ErrGuestMergeConflict
		case !errors.Is(err, pgx.ErrNoRows):
			return fmt.Errorf("read previous guest cart merge: %w", err)
		}

		offers, err := queries.ListMergeOfferIDs(ctx, ids)
		if err != nil {
			return fmt.Errorf("read guest cart offers: %w", err)
		}
		if len(offers) != len(ids) {
			return ErrOfferNotFound
		}

		items, err := listSelections(ctx, queries, profileID)
		if err != nil {
			return err
		}
		quantities := make(map[uuid.UUID]int32, len(items)+len(lines))
		for _, item := range items {
			quantities[item.OfferID] = item.Quantity
		}
		for _, line := range lines {
			quantity := quantities[line.OfferID]
			if quantity > MaxQuantity-line.Quantity {
				return ErrCartLimit
			}
			quantities[line.OfferID] = quantity + line.Quantity
		}
		if len(quantities) > MaxLines {
			return ErrCartLimit
		}
		if err := queries.EnsureActiveCart(ctx, profileID); err != nil {
			return fmt.Errorf("get or create merged cart: %w", err)
		}
		cartID, err := queries.LockActiveCart(ctx, profileID)
		if err != nil {
			return fmt.Errorf("lock merged cart: %w", err)
		}
		for _, line := range lines {
			if err := queries.SetCartItem(ctx, cartsql.SetCartItemParams{
				CartID: cartID, OfferID: line.OfferID, Quantity: quantities[line.OfferID],
			}); err != nil {
				return fmt.Errorf("merge cart selection: %w", err)
			}
		}
		if err := queries.RecordGuestMerge(ctx, cartsql.RecordGuestMergeParams{
			ProfileID: profileID, GuestCartID: guestID, SelectionFingerprint: fingerprint[:],
		}); err != nil {
			return fmt.Errorf("record guest cart merge: %w", err)
		}
		return nil
	})
}

func selectionFingerprint(lines []Selection) [sha256.Size]byte {
	ordered := slices.Clone(lines)
	slices.SortFunc(ordered, func(left, right Selection) int {
		return bytes.Compare(left.OfferID[:], right.OfferID[:])
	})
	encoded := make([]byte, 0, len(lines)*(len(uuid.UUID{})+4))
	for _, line := range ordered {
		encoded = append(encoded, line.OfferID[:]...)
		encoded = binary.BigEndian.AppendUint32(encoded, uint32(line.Quantity))
	}
	return sha256.Sum256(encoded)
}
