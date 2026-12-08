package search

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"eneba.local/monorepo/apps/api/internal/features/search/internal/searchsql"
	"eneba.local/monorepo/apps/api/internal/platform/db"
)

type Suggestion struct {
	Slug     string
	Name     string
	Platform string
	Region   string
}

type Store struct {
	pool    *pgxpool.Pool
	queries *searchsql.Queries
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool, queries: searchsql.New(pool)}
}

// NormalizeTerm applies the same token boundaries as the indexed document.
func NormalizeTerm(raw string) string {
	fields := strings.FieldsFunc(strings.ToLower(raw), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	return strings.Join(fields, " ")
}

func (s *Store) Suggest(ctx context.Context, term string, limit int32) ([]Suggestion, error) {
	suggestions := []Suggestion{}
	err := s.read(ctx, func(queries *searchsql.Queries) error {
		rows, err := queries.SuggestProducts(ctx, searchsql.SuggestProductsParams{Query: term, Maximum: limit})
		if err != nil {
			return err
		}
		for _, row := range rows {
			suggestions = append(suggestions, Suggestion(row))
		}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("suggest search products: %w", err)
	}
	return suggestions, nil
}

func (s *Store) Correction(ctx context.Context, term string) (*string, error) {
	var correction *string
	err := s.read(ctx, func(queries *searchsql.Queries) error {
		name, err := queries.SearchCorrection(ctx, term)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		correction = &name
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("find search correction: %w", err)
	}
	return correction, nil
}

func (s *Store) read(ctx context.Context, run func(*searchsql.Queries) error) error {
	return pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := db.ConfigureTrigramSearch(ctx, tx); err != nil {
			return err
		}
		return run(s.queries.WithTx(tx))
	})
}
