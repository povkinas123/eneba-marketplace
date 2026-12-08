package httpapi

import (
	"encoding/json"
	"mime"
	"net/http"
	"net/http/httptest"
	"testing"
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
