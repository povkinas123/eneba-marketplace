package seed

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"eneba.local/monorepo/apps/api/internal/platform/keycipher"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	accountFixtureProduct       = "Orbit Workshop Demo"
	accountFixtureSeller        = "Demo Account Seller"
	accountFixturePrice   int64 = 499
)

var (
	accountFixtureNamespace = uuid.MustParse("25985f56-5a8b-4d2d-9f2d-207307122dca")
	accountFixtureStarted   = time.Date(2026, 8, 1, 12, 0, 0, 0, time.UTC)
)

// ApplyAccount adds demo order history for an existing verified Better Auth user.
func ApplyAccount(ctx context.Context, pool *pgxpool.Pool, email string, cipher *keycipher.Cipher) error {
	if cipher == nil {
		return errors.New("account fixtures require key encryption")
	}
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" {
		return errors.New("account fixtures require a verified account email")
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", advisoryLockID); err != nil {
			return fmt.Errorf("lock seed transaction: %w", err)
		}

		var userID uuid.UUID
		err := tx.QueryRow(ctx, `
			SELECT id FROM auth."user"
			WHERE email = $1 AND "emailVerified"
			FOR SHARE
		`, email).Scan(&userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return errors.New("account fixtures require an existing verified user")
		}
		if err != nil {
			return fmt.Errorf("find verified fixture user: %w", err)
		}

		profileID, err := ensureFixtureProfile(ctx, tx, userID)
		if err != nil {
			return err
		}
		offerID, err := ensureFixtureOffer(ctx, tx)
		if err != nil {
			return err
		}

		for i, status := range []string{"placed", "fulfilled", "cancelled"} {
			order := accountFixtureOrder{
				identity:    userID.String() + "/" + status,
				status:      status,
				purchasedAt: accountFixtureStarted.Add(time.Duration(i) * time.Hour),
				profileID:   profileID,
				offerID:     offerID,
			}
			if err := order.insert(ctx, tx, cipher); err != nil {
				return err
			}
		}
		return nil
	})
}

func accountFixtureID(identity string) uuid.UUID {
	return uuid.NewSHA1(accountFixtureNamespace, []byte(identity))
}

func ensureFixtureProfile(ctx context.Context, tx pgx.Tx, userID uuid.UUID) (uuid.UUID, error) {
	if _, err := tx.Exec(ctx, `
		INSERT INTO account.profiles (id, auth_user_id) VALUES ($1, $2)
		ON CONFLICT (auth_user_id) DO NOTHING
	`, accountFixtureID(userID.String()+"/profile"), userID); err != nil {
		return uuid.Nil, fmt.Errorf("create fixture profile: %w", err)
	}
	var profileID uuid.UUID
	if err := tx.QueryRow(ctx, `
		SELECT id FROM account.profiles WHERE auth_user_id = $1
	`, userID).Scan(&profileID); err != nil {
		return uuid.Nil, fmt.Errorf("read fixture profile: %w", err)
	}
	return profileID, nil
}

func ensureFixtureOffer(ctx context.Context, tx pgx.Tx) (uuid.UUID, error) {
	productID := accountFixtureID("product")
	sellerID := accountFixtureID("seller")
	offerID := accountFixtureID("offer")

	if _, err := tx.Exec(ctx, `
		INSERT INTO catalog.products (id, slug, name, platform, region, kind, active)
		VALUES ($1, 'account-fixture-orbit-workshop', $2, 'Steam', 'Global', 'game', false)
		ON CONFLICT (id) DO NOTHING
	`, productID, accountFixtureProduct); err != nil {
		return uuid.Nil, fmt.Errorf("insert fixture product: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO catalog.sellers (id, slug, name)
		VALUES ($1, 'account-fixture-seller', $2)
		ON CONFLICT (id) DO NOTHING
	`, sellerID, accountFixtureSeller); err != nil {
		return uuid.Nil, fmt.Errorf("insert fixture seller: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO catalog.offers (id, product_id, seller_id, price_cents, active)
		VALUES ($1, $2, $3, $4, false)
		ON CONFLICT (id) DO NOTHING
	`, offerID, productID, sellerID, accountFixturePrice); err != nil {
		return uuid.Nil, fmt.Errorf("insert fixture offer: %w", err)
	}
	return offerID, nil
}

type accountFixtureOrder struct {
	identity    string
	status      string
	purchasedAt time.Time
	profileID   uuid.UUID
	offerID     uuid.UUID
}

func (order accountFixtureOrder) insert(ctx context.Context, tx pgx.Tx, cipher *keycipher.Cipher) error {
	cartID := accountFixtureID(order.identity + "/cart")
	attemptID := accountFixtureID(order.identity + "/attempt")
	orderID := accountFixtureID(order.identity + "/order")
	itemID := accountFixtureID(order.identity + "/item")
	quantity := int64(1)
	if order.status == "fulfilled" {
		quantity = 2
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO cart.carts (id, profile_id, status, created_at)
		VALUES ($1, $2, 'checked_out', $3)
		ON CONFLICT (id) DO NOTHING
	`, cartID, order.profileID, order.purchasedAt); err != nil {
		return fmt.Errorf("insert fixture cart: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO checkout.attempts (id, cart_id, profile_id, idempotency_key, status, created_at)
		VALUES ($1, $2, $3, 'account-fixture', 'completed', $4)
		ON CONFLICT (id) DO NOTHING
	`, attemptID, cartID, order.profileID, order.purchasedAt); err != nil {
		return fmt.Errorf("insert fixture checkout attempt: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO orders.orders (id, checkout_attempt_id, status, total_cents, created_at)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (id) DO NOTHING
	`, orderID, attemptID, order.status, accountFixturePrice*quantity, order.purchasedAt); err != nil {
		return fmt.Errorf("insert fixture order: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO orders.items (id, order_id, offer_id, product_name, seller_name, quantity, unit_price_cents)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (id) DO NOTHING
	`, itemID, orderID, order.offerID, accountFixtureProduct, accountFixtureSeller, quantity, accountFixturePrice); err != nil {
		return fmt.Errorf("insert fixture order item: %w", err)
	}
	if order.status == "fulfilled" {
		return order.insertKeys(ctx, tx, cipher, itemID)
	}
	return nil
}

func (order accountFixtureOrder) insertKeys(ctx context.Context, tx pgx.Tx, cipher *keycipher.Cipher, itemID uuid.UUID) error {
	for i := 1; i <= 2; i++ {
		keyID := accountFixtureID(fmt.Sprintf("%s/key/%d", order.identity, i))
		code := fmt.Sprintf("DEMO-KEY-ORBIT-%03d", i)
		ciphertext, err := cipher.Seal(keyID, code)
		if err != nil {
			return fmt.Errorf("encrypt fixture key: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO catalog.keys (id, offer_id, ciphertext, status, order_item_id)
			VALUES ($1, $2, $3, 'sold', $4)
			ON CONFLICT (id) DO NOTHING
		`, keyID, order.offerID, ciphertext, itemID); err != nil {
			return fmt.Errorf("insert fixture key: %w", err)
		}
	}
	return nil
}
