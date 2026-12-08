package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/httpapi"
)

const testCronSecret = "test-secret-for-scheduled-maintenance"

func TestScheduledMaintenanceSecret(t *testing.T) {
	for _, test := range []struct {
		name   string
		mode   string
		secret string
		want   string
		fail   bool
	}{
		{name: "default", secret: testCronSecret},
		{name: "persistent", mode: "persistent"},
		{name: "scheduled", mode: "scheduled", secret: testCronSecret, want: testCronSecret},
		{name: "missing secret", mode: "scheduled", fail: true},
		{name: "short secret", mode: "scheduled", secret: "short", fail: true},
		{name: "invalid header value", mode: "scheduled", secret: testCronSecret + "\n", fail: true},
		{name: "unknown mode", mode: "wrong", secret: testCronSecret, fail: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := scheduledMaintenanceSecret(test.mode, test.secret)
			if (err != nil) != test.fail || got != test.want {
				t.Errorf("unexpected maintenance configuration result %v", err)
			}
		})
	}
}

func TestMaintenanceRequest(t *testing.T) {
	valid := "Bearer " + testCronSecret
	for _, test := range []struct {
		name   string
		method string
		auth   []string
		want   int
	}{
		{name: "wrong method", method: http.MethodGet, auth: []string{valid}, want: http.StatusMethodNotAllowed},
		{name: "missing token", method: http.MethodPost, want: http.StatusUnauthorized},
		{name: "wrong token", method: http.MethodPost, auth: []string{"Bearer wrong"}, want: http.StatusUnauthorized},
		{name: "duplicate credentials", method: http.MethodPost, auth: []string{valid, valid}, want: http.StatusUnauthorized},
		{name: "authorized", method: http.MethodPost, auth: []string{valid}, want: http.StatusNoContent},
	} {
		t.Run(test.name, func(t *testing.T) {
			var calls int
			router, spec := httpapi.New(nil, nil, nil, nil, nil, httpapi.Authentication{})
			router.Post(maintenancePath, maintenanceHandler(testCronSecret, slog.New(slog.DiscardHandler), maintenanceJob{
				name: "fixture", timeout: time.Minute, run: func(context.Context) error {
					calls++
					return nil
				},
			}))
			if spec.Paths[maintenancePath] != nil {
				t.Fatal("maintenance route was exposed in the public OpenAPI contract")
			}
			req := httptest.NewRequest(test.method, maintenancePath, nil)
			for _, auth := range test.auth {
				req.Header.Add("Authorization", auth)
			}
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			if res.Code != test.want {
				t.Errorf("status = %d, want %d", res.Code, test.want)
			}
			wantCalls := 0
			if test.want == http.StatusNoContent {
				wantCalls = 1
			}
			if calls != wantCalls {
				t.Errorf("maintenance ran %d times, want %d", calls, wantCalls)
			}
			if test.method == http.MethodPost && res.Header().Get("Cache-Control") != "no-store" {
				t.Error("maintenance response was cacheable")
			}
		})
	}
}

func TestMaintenanceAttemptsEveryJobWithinItsOwnDeadline(t *testing.T) {
	var calls []string
	handler := maintenanceHandler(testCronSecret, slog.New(slog.DiscardHandler),
		maintenanceJob{name: "expiry", timeout: 0, run: func(ctx context.Context) error {
			calls = append(calls, "expiry")
			if !errors.Is(ctx.Err(), context.DeadlineExceeded) {
				t.Error("expiry did not receive an expired context")
			}
			return ctx.Err()
		}},
		maintenanceJob{name: "delivery", timeout: time.Minute, run: func(ctx context.Context) error {
			calls = append(calls, "delivery")
			if _, ok := ctx.Deadline(); !ok || ctx.Err() != nil {
				t.Error("delivery did not receive its own live deadline")
			}
			return errors.New("delivery failed")
		}},
		maintenanceJob{name: "ranking", timeout: time.Minute, run: func(context.Context) error {
			calls = append(calls, "ranking")
			return nil
		}},
	)
	req := httptest.NewRequest(http.MethodPost, maintenancePath, nil)
	req.Header.Set("Authorization", "Bearer "+testCronSecret)
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusServiceUnavailable || res.Body.Len() != 0 {
		t.Error("maintenance must return a generic failure status when any job fails")
	}
	if !slices.Equal(calls, []string{"expiry", "delivery", "ranking"}) {
		t.Errorf("jobs ran in order %v", calls)
	}
}

func TestDeploymentRevisionPrefersVercel(t *testing.T) {
	t.Setenv("VERCEL_GIT_COMMIT_SHA", "vercel-revision")
	t.Setenv("RENDER_GIT_COMMIT", "render-revision")
	if got := deploymentRevision(); got != "vercel-revision" {
		t.Errorf("revision = %q, want Vercel revision", got)
	}
	t.Setenv("VERCEL_GIT_COMMIT_SHA", "")
	if got := deploymentRevision(); got != "render-revision" {
		t.Errorf("revision = %q, want Render revision", got)
	}
}
