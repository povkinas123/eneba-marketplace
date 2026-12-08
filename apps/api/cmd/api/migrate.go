package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/stdlib"

	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/migrations"
)

func migrateUp() error {
	config, err := db.LoadConfig()
	if err != nil {
		return err
	}
	conn := stdlib.OpenDB(*config.ConnConfig)
	defer func() { _ = conn.Close() }()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()

	provider, err := migrations.NewProvider(conn)
	if err != nil {
		return fmt.Errorf("initialize Goose: %w", err)
	}
	applied, err := provider.Up(ctx)
	if err != nil {
		return fmt.Errorf("migrate PostgreSQL up: %w", err)
	}
	slog.Info("PostgreSQL migrations complete", "applied", len(applied))
	return nil
}
