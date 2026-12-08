package db

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// ConfigureTrigramSearch keeps similarity and query planning local to the
// transaction so the connection can return to the pool with its usual settings.
func ConfigureTrigramSearch(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, "SET LOCAL pg_trgm.word_similarity_threshold = '0.40'; SET LOCAL plan_cache_mode = force_custom_plan"); err != nil {
		return fmt.Errorf("configure trigram search: %w", err)
	}
	return nil
}
