package httpapi

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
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
