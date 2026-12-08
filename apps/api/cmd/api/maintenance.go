package main

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"
)

const maintenancePath = "/internal/maintenance"

func scheduledMaintenanceSecret(mode, secret string) (string, error) {
	switch mode {
	case "", "persistent":
		return "", nil
	case "scheduled":
		if len(secret) < 32 || strings.IndexFunc(secret, func(r rune) bool { return r < '!' || r > '~' }) >= 0 {
			return "", errors.New("scheduled API maintenance requires a CRON_SECRET of at least 32 visible ASCII characters")
		}
		return secret, nil
	default:
		return "", errors.New("API_BACKGROUND_MODE must be persistent or scheduled")
	}
}

func deploymentRevision() string {
	if sha := os.Getenv("VERCEL_GIT_COMMIT_SHA"); sha != "" {
		return sha
	}
	return os.Getenv("RENDER_GIT_COMMIT")
}

type maintenanceJob struct {
	name    string
	timeout time.Duration
	run     func(context.Context) error
}

func maintenanceHandler(secret string, logger *slog.Logger, jobs ...maintenanceJob) http.HandlerFunc {
	expected := sha256.Sum256([]byte("Bearer " + secret))
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		provided := sha256.Sum256([]byte(r.Header.Get("Authorization")))
		if len(r.Header.Values("Authorization")) != 1 || subtle.ConstantTimeCompare(provided[:], expected[:]) != 1 {
			w.Header().Set("WWW-Authenticate", "Bearer")
			w.WriteHeader(http.StatusUnauthorized)
			return
		}

		status := http.StatusNoContent
		for _, job := range jobs {
			if r.Context().Err() != nil {
				status = http.StatusServiceUnavailable
				break
			}
			ctx, cancel := context.WithTimeout(r.Context(), job.timeout)
			err := job.run(ctx)
			timedOut := ctx.Err() != nil
			cancel()
			if err != nil || timedOut {
				logger.WarnContext(r.Context(), "Scheduled maintenance task failed", "task", job.name)
				status = http.StatusServiceUnavailable
			}
		}
		w.WriteHeader(status)
	}
}
