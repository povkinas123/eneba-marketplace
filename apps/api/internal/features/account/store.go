package account

import (
	"context"
	"errors"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/account/internal/accountsql"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrAuthUserNotFound = errors.New("auth user no longer exists")

type Store struct {
	queries *accountsql.Queries
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{queries: accountsql.New(pool)}
}

func (s *Store) ResolveProfile(ctx context.Context, userID uuid.UUID) (uuid.UUID, error) {
	profile, err := s.queries.FindProfileByAuthUser(ctx, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		profile, err = s.queries.CreateProfileForAuthUser(ctx, userID)
		if errors.Is(err, pgx.ErrNoRows) {
			// A concurrent first request may have inserted the profile.
			profile, err = s.queries.FindProfileByAuthUser(ctx, userID)
		}
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrAuthUserNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("resolve account profile: %w", err)
	}
	return profile, nil
}
