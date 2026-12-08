package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"eneba.local/monorepo/apps/api/internal/features/account"
	"eneba.local/monorepo/apps/api/internal/platform/authn"
	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"
)

const bearerSecurity = "bearerAuth"

type Authentication struct {
	VerifyToken    func(context.Context, string) (uuid.UUID, error)
	ResolveProfile func(context.Context, uuid.UUID) (uuid.UUID, error)
}

func (auth Authentication) protect(api huma.API, op *huma.Operation) {
	op.Security = []map[string][]string{{bearerSecurity: {}}}
	op.Errors = append(op.Errors, http.StatusUnauthorized)
	op.Middlewares = append(op.Middlewares, func(ctx huma.Context, next func(huma.Context)) {
		authorization := strings.Fields(ctx.Header("Authorization"))
		if auth.VerifyToken == nil || len(authorization) != 2 || !strings.EqualFold(authorization[0], "Bearer") {
			writeUnauthorized(api, ctx)
			return
		}
		userID, err := auth.VerifyToken(ctx.Context(), authorization[1])
		if err != nil || userID == uuid.Nil {
			writeUnauthorized(api, ctx)
			return
		}
		next(huma.WithContext(ctx, authn.WithUserID(ctx.Context(), userID)))
	})
}

type profileContextKey struct{}

func authenticatedProfile(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(profileContextKey{}).(uuid.UUID)
	return id
}

func (auth Authentication) profileMiddleware(api huma.API) func(huma.Context, func(huma.Context)) {
	return func(ctx huma.Context, next func(huma.Context)) {
		if auth.ResolveProfile == nil {
			writeAuthError(api, ctx, http.StatusServiceUnavailable, "Account data is unavailable")
			return
		}
		profileID, err := auth.ResolveProfile(ctx.Context(), authn.UserID(ctx.Context()))
		if errors.Is(err, account.ErrAuthUserNotFound) {
			writeUnauthorized(api, ctx)
			return
		}
		if err != nil {
			slog.ErrorContext(ctx.Context(), "Resolve account profile", "error", err)
			writeAuthError(api, ctx, http.StatusServiceUnavailable, "Account data is unavailable")
			return
		}
		next(huma.WithValue(ctx, profileContextKey{}, profileID))
	}
}

func writeUnauthorized(api huma.API, ctx huma.Context) {
	ctx.SetHeader("WWW-Authenticate", "Bearer")
	writeAuthError(api, ctx, http.StatusUnauthorized, "Sign in to access your account")
}

func writeAuthError(api huma.API, ctx huma.Context, status int, message string) {
	if err := huma.WriteErr(api, ctx, status, message); err != nil {
		slog.ErrorContext(ctx.Context(), "Write auth error", "error", err)
	}
}
