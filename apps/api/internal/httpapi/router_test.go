package httpapi

import (
	"cmp"
	"encoding/json"
	"mime"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestHealth(t *testing.T) {
	router, spec := New(nil, nil, nil, nil, nil, Authentication{})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/healthz", nil))

	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusOK)
	}
	if contentType, _, err := mime.ParseMediaType(response.Header().Get("Content-Type")); err != nil || contentType != "application/json" {
		t.Fatalf("unexpected Content-Type %q", response.Header().Get("Content-Type"))
	}
	var body map[string]string
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body) != 1 || body["status"] != "ok" {
		t.Fatalf("unexpected health response: %s", response.Body)
	}

	path := spec.Paths["/v1/healthz"]
	if path == nil || path.Get == nil || path.Get.OperationID != "healthz" {
		t.Fatal("OpenAPI contract is missing GET /v1/healthz")
	}
	if _, exists := path.Get.Responses["200"]; !exists {
		t.Fatal("OpenAPI contract is missing the 200 response")
	}
}

func TestSchemaRoutesAreDisabled(t *testing.T) {
	router, _ := New(nil, nil, nil, nil, nil, Authentication{})
	for _, path := range []string{"/openapi.json", "/openapi.yaml", "/docs", "/schemas/HealthStatus.json"} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		if response.Code != http.StatusNotFound {
			t.Errorf("GET %s: status = %d, want %d", path, response.Code, http.StatusNotFound)
		}
	}
}

func TestDeploymentHealth(t *testing.T) {
	startedAt := time.Date(2026, 12, 8, 12, 34, 56, 789, time.FixedZone("local", 2*60*60))
	for _, sha := range []string{"254a6ccf0b5db9f5cb4ec109ee16fa5c05c19e7f", ""} {
		router, spec := New(nil, nil, nil, nil, nil, Authentication{})
		RegisterDeploymentHealth(router, sha, startedAt)

		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/healthz", nil))
		if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" ||
			response.Header().Get("Content-Type") != "application/json" {
			t.Fatalf("unexpected deployment health response: %d %v", response.Code, response.Header())
		}
		var body map[string]string
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		wantSHA := cmp.Or(sha, "unknown")
		if len(body) != 3 || body["status"] != "ok" || body["sha"] != wantSHA || body["startedAt"] != "2026-12-08T10:34:56.000000789Z" {
			t.Fatalf("unexpected deployment health response: %s", response.Body)
		}
		if _, exists := spec.Paths["/healthz"]; exists {
			t.Fatal("deployment health belongs outside the versioned API contract")
		}
	}
}
