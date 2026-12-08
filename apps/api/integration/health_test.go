//go:build integration

package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime"
	"net/http"
	"testing"
	"time"

	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/network"
	"github.com/testcontainers/testcontainers-go/wait"
)

func TestAPIHealthInContainer(t *testing.T) {
	const (
		port          = "10000/tcp"
		deploySHA     = "0123456789abcdef0123456789abcdef01234567"
		runtimeUser   = "api_runtime"
		runtimeSecret = "runtime-test"
		deployHealth  = "/healthz"
	)
	ctx, cancel := context.WithTimeout(t.Context(), 4*time.Minute)
	defer cancel()

	const postgresAlias = "postgres"
	testNetwork, err := network.New(ctx)
	testcontainers.CleanupNetwork(t, testNetwork)
	if err != nil {
		t.Fatalf("create API test network: %v", err)
	}
	databaseConfig := startPostgres(t, ctx, network.WithNetwork([]string{postgresAlias}, testNetwork))
	database, _ := newMigrationProvider(t, databaseConfig)
	// The runtime role can connect but cannot run migrations. Only the direct
	// connection can create the schemas on this initially unmigrated database.
	if _, err := database.ExecContext(ctx, "CREATE ROLE api_runtime LOGIN PASSWORD 'runtime-test'"); err != nil {
		t.Fatalf("create runtime role: %v", err)
	}

	runtimeDSN := fmt.Sprintf("postgres://%s:%s@%s:5432/%s?sslmode=disable",
		runtimeUser, runtimeSecret, postgresAlias, postgresDatabase)
	directDSN := fmt.Sprintf("postgres://%s:%s@%s:5432/%s?sslmode=disable",
		postgresUser, postgresPassword, postgresAlias, postgresDatabase)
	var buildLog bytes.Buffer
	container, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{
			FromDockerfile: testcontainers.FromDockerfile{
				Context:        repositoryRoot(t),
				Dockerfile:     "apps/api/Dockerfile",
				BuildLogWriter: &buildLog,
			},
			Env: map[string]string{
				"PORT":                "10000",
				"MIGRATE_ON_START":    "true",
				"DATABASE_URL":        runtimeDSN,
				"DATABASE_DIRECT_URL": directDSN,
				"RENDER_GIT_COMMIT":   deploySHA,
			},
			Networks:     []string{testNetwork.Name},
			ExposedPorts: []string{port},
			WaitingFor:   wait.ForHTTP(deployHealth).WithPort(port).WithStartupTimeout(time.Minute),
		},
		Started: true,
	})
	testcontainers.CleanupContainer(t, container)
	if err != nil {
		t.Fatalf("start API container: %v\n%s", err, &buildLog)
	}

	endpoint, err := container.PortEndpoint(ctx, port, "http")
	if err != nil {
		t.Fatal(err)
	}
	var migrated bool
	if err := database.QueryRowContext(ctx, "SELECT to_regclass('checkout.delivery_outbox') IS NOT NULL").Scan(&migrated); err != nil || !migrated {
		t.Fatalf("deployment became healthy before finishing migrations: (%v, %v)", migrated, err)
	}

	client := &http.Client{Timeout: 5 * time.Second}
	for _, path := range []string{deployHealth, "/v1/healthz"} {
		t.Run(path, func(t *testing.T) {
			request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+path, nil)
			if err != nil {
				t.Fatal(err)
			}
			response, err := client.Do(request)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				if err := response.Body.Close(); err != nil {
					t.Error(err)
				}
			})
			if response.StatusCode != http.StatusOK {
				t.Fatalf("health status = %d, want %d", response.StatusCode, http.StatusOK)
			}
			if contentType, _, err := mime.ParseMediaType(response.Header.Get("Content-Type")); err != nil || contentType != "application/json" {
				t.Errorf("unexpected Content-Type %q", response.Header.Get("Content-Type"))
			}
			var body map[string]string
			if err := json.NewDecoder(response.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if path == deployHealth {
				if len(body) != 3 || body["status"] != "ok" || body["sha"] != deploySHA {
					t.Fatalf("deployment health response = %q", body)
				}
				if got := response.Header.Get("Cache-Control"); got != "no-store" {
					t.Errorf("deployment health Cache-Control = %q, want no-store", got)
				}
				if _, err := time.Parse(time.RFC3339Nano, body["startedAt"]); err != nil {
					t.Errorf("deployment health start time = %q: %v", body["startedAt"], err)
				}
				return
			}
			if len(body) != 1 || body["status"] != "ok" {
				t.Errorf("versioned health response = %q, want status ok", body)
			}
		})
	}
}
