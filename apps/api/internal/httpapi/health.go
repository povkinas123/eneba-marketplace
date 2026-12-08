package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/go-chi/chi/v5"
)

type HealthStatus struct {
	Status string `json:"status" enum:"ok"`
}

type healthOutput struct {
	Body HealthStatus
}

func registerHealth(api huma.API) {
	huma.Get(api, "/v1/healthz", func(_ context.Context, _ *struct{}) (*healthOutput, error) {
		return &healthOutput{Body: HealthStatus{Status: "ok"}}, nil
	}, func(operation *huma.Operation) {
		operation.OperationID = "healthz"
		operation.Summary = "Check API health"
	})
}

type deploymentHealthStatus struct {
	Status    string `json:"status"`
	SHA       string `json:"sha"`
	StartedAt string `json:"startedAt"`
}

// RegisterDeploymentHealth adds Render's liveness probe outside the versioned API.
func RegisterDeploymentHealth(router chi.Router, sha string, startedAt time.Time) {
	if sha == "" {
		sha = "unknown"
	}
	body := deploymentHealthStatus{
		Status:    "ok",
		SHA:       sha,
		StartedAt: startedAt.UTC().Format(time.RFC3339Nano),
	}
	router.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(body)
	})
}
