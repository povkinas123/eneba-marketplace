//go:build integration

package integration

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"

	"eneba.local/monorepo/apps/api/internal/platform/migrations"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

const (
	// Keep this image pin in sync with docker-compose.yml.
	postgresImage    = "postgres:18.7-bookworm@sha256:e742a2668255221388004f3a42b6150a2103f5054ab3a4a93ae9e4f01e551c35"
	postgresDatabase = "eneba"
	postgresUser     = "eneba"
	postgresPassword = "eneba-test"
)

func repositoryRoot(t *testing.T) string {
	t.Helper()

	// Go runs the integration tests from this package directory.
	root, err := filepath.Abs("../../..")
	if err != nil {
		t.Fatalf("resolve repository root: %v", err)
	}
	return root
}

func startPostgres(t *testing.T, ctx context.Context, customizers ...testcontainers.ContainerCustomizer) *pgxpool.Config {
	t.Helper()

	options := []testcontainers.ContainerCustomizer{
		postgres.WithDatabase(postgresDatabase),
		postgres.WithUsername(postgresUser),
		postgres.WithPassword(postgresPassword),
		postgres.WithInitScripts(filepath.Join(repositoryRoot(t), "infra", "postgres", "init.sql")),
		postgres.BasicWaitStrategies(),
	}
	container, err := postgres.Run(ctx, postgresImage, append(options, customizers...)...)
	testcontainers.CleanupContainer(t, container)
	if err != nil {
		t.Fatalf("start PostgreSQL container: %v", err)
	}

	dsn, err := container.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		t.Fatalf("get PostgreSQL connection string: %v", err)
	}
	config, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("invalid PostgreSQL test connection string")
	}
	return config
}

func newMigrationProvider(t *testing.T, config *pgxpool.Config) (*sql.DB, *goose.Provider) {
	t.Helper()

	connection := stdlib.OpenDB(*config.ConnConfig)
	t.Cleanup(func() {
		if err := connection.Close(); err != nil {
			t.Errorf("close migration connection: %v", err)
		}
	})
	provider, err := migrations.NewProvider(connection)
	if err != nil {
		t.Fatalf("create migration provider: %v", err)
	}
	return connection, provider
}

func migrateUp(t *testing.T, ctx context.Context, provider *goose.Provider) []*goose.MigrationResult {
	t.Helper()

	results, err := provider.Up(ctx)
	if err != nil {
		t.Fatalf("apply PostgreSQL migrations: %v", err)
	}
	return results
}
