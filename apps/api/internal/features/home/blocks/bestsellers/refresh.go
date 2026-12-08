package bestsellers

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	refreshInterval = 5 * time.Minute
	refreshTimeout  = 15 * time.Second
	refreshLockID   = 0x454E484F4D455442
)

// Refresh tries to update the ranking while allowing requests to read its last snapshot.
func Refresh(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var locked bool
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock($1::bigint)", int64(refreshLockID)).Scan(&locked); err != nil {
			return fmt.Errorf("lock bestseller refresh: %w", err)
		}
		if !locked {
			return nil
		}
		if _, err := tx.Exec(ctx, "REFRESH MATERIALIZED VIEW CONCURRENTLY home.bestseller_sales"); err != nil {
			return fmt.Errorf("refresh bestseller sales: %w", err)
		}
		return nil
	})
}

// RunRefresh refreshes the ranking on startup and every five minutes until context cancellation.
func RunRefresh(ctx context.Context, pool *pgxpool.Pool, logger *slog.Logger) {
	refresh := func() {
		refreshCtx, cancel := context.WithTimeout(ctx, refreshTimeout)
		defer cancel()
		if err := Refresh(refreshCtx, pool); err != nil && ctx.Err() == nil {
			logger.Error("Bestseller refresh failed", "error", err)
		}
	}

	refresh()
	ticker := time.NewTicker(refreshInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			refresh()
		}
	}
}
