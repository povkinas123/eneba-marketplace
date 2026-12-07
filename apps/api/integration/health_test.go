//go:build integration

package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"mime"
	"net/http"
	"path/filepath"
	"testing"
	"time"

	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
)

func TestAPIHealthInContainer(t *testing.T) {
	const port = "8080/tcp"
	const healthPath = "/v1/healthz"
	ctx, cancel := context.WithTimeout(t.Context(), 4*time.Minute)
	defer cancel()

	// Go runs the test in this package directory. The production Dockerfile uses the repo root.
	root, err := filepath.Abs("../../..")
	if err != nil {
		t.Fatal(err)
	}
	var buildLog bytes.Buffer
	container, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{
			FromDockerfile: testcontainers.FromDockerfile{
				Context:        root,
				Dockerfile:     "apps/api/Dockerfile",
				BuildLogWriter: &buildLog,
			},
			Env:          map[string]string{"API_ADDR": "0.0.0.0:8080"},
			ExposedPorts: []string{port},
			WaitingFor:   wait.ForHTTP(healthPath).WithPort(port).WithStartupTimeout(time.Minute),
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
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+healthPath, nil)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 5 * time.Second}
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
	if len(body) != 1 || body["status"] != "ok" {
		t.Errorf("health response = %q, want status ok", body)
	}
}
