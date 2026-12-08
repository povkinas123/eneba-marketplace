package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"

	"eneba.local/monorepo/apps/api/internal/platform/db"
	"eneba.local/monorepo/apps/api/internal/platform/migrations"
)

func migrateUp() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if os.Getenv("DATABASE_DIRECT_URL") != "" {
		return migrateDirect(ctx)
	}

	config, err := db.LoadConfig()
	if err != nil {
		return err
	}
	return applyMigrations(ctx, config)
}

func migrateOnStart(ctx context.Context, enabled string) error {
	switch enabled {
	case "", "false":
		return nil
	case "true":
		return migrateDirect(ctx)
	default:
		return errors.New("MIGRATE_ON_START must be true or false")
	}
}

func migrateDirect(ctx context.Context) error {
	config, err := db.LoadDirectConfig()
	if err != nil {
		return err
	}
	return applyMigrations(ctx, config)
}

func applyMigrations(ctx context.Context, config *pgxpool.Config) error {
	conn := stdlib.OpenDB(*config.ConnConfig)
	defer func() { _ = conn.Close() }()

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
