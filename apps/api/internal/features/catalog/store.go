package catalog

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"eneba.local/monorepo/apps/api/internal/features/catalog/internal/catalogsql"
)

var ErrProductNotFound = errors.New("catalog product not found")

type Product struct {
	ID               uuid.UUID
	Slug             string
	Name             string
	Platform         string
	Region           string
	ImageURL         *string
	Type             *string
	LowestPriceCents *int64
}

type Store struct {
	queries *catalogsql.Queries
	pool    *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{queries: catalogsql.New(pool), pool: pool}
}

func (s *Store) GetActiveProductBySlug(ctx context.Context, slug string) (Product, error) {
	row, err := s.queries.GetActiveProductBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return Product{}, ErrProductNotFound
	}
	if err != nil {
		return Product{}, err
	}
	return Product{
		ID:               row.ID,
		Slug:             row.Slug,
		Name:             row.Name,
		Platform:         row.Platform,
		Region:           row.Region,
		ImageURL:         row.ImageUrl,
		Type:             row.Kind,
		LowestPriceCents: availablePrice(row.PriceCents),
	}, nil
}
