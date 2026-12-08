package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// LoadConfig reads the database connection settings, defaulting to local Compose Postgres.
func LoadConfig() (*pgxpool.Config, error) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		port := os.Getenv("POSTGRES_PORT")
		if port == "" {
			port = "5432"
		}
		number, err := strconv.ParseUint(port, 10, 16)
		if err != nil || number == 0 {
			return nil, errors.New("POSTGRES_PORT must be a port number from 1 to 65535")
		}
		dsn = fmt.Sprintf("postgres://eneba:eneba-local@127.0.0.1:%d/eneba?sslmode=disable", number)
	}

	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		// A parse error can include the original connection string.
		return nil, errors.New("invalid DATABASE_URL")
	}
	return config, nil
}

// LoadDirectConfig requires an explicit database URL for operations that hold session locks.
func LoadDirectConfig() (*pgxpool.Config, error) {
	dsn := os.Getenv("DATABASE_DIRECT_URL")
	if dsn == "" {
		return nil, errors.New("DATABASE_DIRECT_URL is required")
	}
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, errors.New("invalid DATABASE_DIRECT_URL")
	}
	if isPoolerHost(config.ConnConfig.Host) {
		return nil, errors.New("DATABASE_DIRECT_URL must use a direct PostgreSQL connection")
	}
	for _, fallback := range config.ConnConfig.Fallbacks {
		if isPoolerHost(fallback.Host) {
			return nil, errors.New("DATABASE_DIRECT_URL must use a direct PostgreSQL connection")
		}
	}
	return config, nil
}

func isPoolerHost(host string) bool {
	endpoint, _, _ := strings.Cut(strings.ToLower(host), ".")
	return strings.HasSuffix(endpoint, "-pooler")
}

// Open creates a pool and verifies that it can connect within the caller's deadline.
func Open(ctx context.Context, config *pgxpool.Config) (*pgxpool.Pool, error) {
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("create PostgreSQL pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping PostgreSQL: %w", err)
	}
	return pool, nil
}
