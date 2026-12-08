package authn

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"golang.org/x/time/rate"
)

const defaultSiteOrigin = "http://127.0.0.1:3000"

var (
	errInvalidToken = errors.New("invalid API token")
	errMissingKID   = errors.New("API token has no key ID")
)

type Config struct {
	Issuer   string
	Audience string
	JWKSURL  string
}

func LoadConfig() Config {
	siteOrigin := cmp.Or(os.Getenv("SITE_ORIGIN"), os.Getenv("BETTER_AUTH_URL"), defaultSiteOrigin)
	webOrigin := cmp.Or(os.Getenv("WEB_INTERNAL_ORIGIN"), siteOrigin)
	return Config{
		Issuer:   strings.TrimSuffix(cmp.Or(os.Getenv("AUTH_JWT_ISSUER"), siteOrigin), "/"),
		Audience: cmp.Or(os.Getenv("AUTH_JWT_AUDIENCE"), "eneba-api"),
		JWKSURL:  cmp.Or(os.Getenv("AUTH_JWKS_URL"), strings.TrimSuffix(webOrigin, "/")+"/api/auth/jwks"),
	}
}

type Verifier struct {
	parser *jwt.Parser
	keys   func() (keyfunc.Keyfunc, error)
}

func New(ctx context.Context, config Config) (*Verifier, error) {
	if !validHTTPURL(config.JWKSURL) || !validHTTPURL(config.Issuer) || strings.TrimSpace(config.Audience) == "" {
		return nil, errors.New("invalid API JWT issuer, audience or JWKS URL")
	}
	client := &http.Client{
		Timeout: 2 * time.Second,
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	// The web container can become ready after Go. Fetch keys on first use and
	// let keyfunc recover when the endpoint becomes available or rotates keys.
	keys := sync.OnceValues(func() (keyfunc.Keyfunc, error) {
		return keyfunc.NewDefaultOverrideCtx(ctx, []string{config.JWKSURL}, keyfunc.Override{
			Client:            client,
			HTTPTimeout:       client.Timeout,
			RefreshInterval:   5 * time.Minute,
			RefreshUnknownKID: rate.NewLimiter(rate.Every(5*time.Second), 1),
			RateLimitWaitMax:  time.Millisecond,
		})
	})
	return &Verifier{
		keys: keys,
		parser: jwt.NewParser(
			jwt.WithValidMethods([]string{jwt.SigningMethodEdDSA.Alg()}),
			jwt.WithIssuer(config.Issuer),
			jwt.WithAudience(config.Audience),
			jwt.WithExpirationRequired(),
			jwt.WithStrictDecoding(),
		),
	}, nil
}

func validHTTPURL(raw string) bool {
	parsed, err := url.ParseRequestURI(raw)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") &&
		parsed.Hostname() != "" && parsed.User == nil && parsed.RawQuery == "" && !parsed.ForceQuery && parsed.Fragment == ""
}

func (v *Verifier) Verify(ctx context.Context, encoded string) (uuid.UUID, error) {
	if encoded == "" || len(encoded) > 8192 {
		return uuid.Nil, errInvalidToken
	}
	var claims jwt.RegisteredClaims
	token, err := v.parser.ParseWithClaims(encoded, &claims, func(token *jwt.Token) (any, error) {
		kid, ok := token.Header["kid"].(string)
		if !ok || kid == "" {
			return nil, errMissingKID
		}
		keys, err := v.keys()
		if err != nil {
			return nil, err
		}
		return keys.KeyfuncCtx(ctx)(token)
	})
	if err != nil || !token.Valid {
		return uuid.Nil, fmt.Errorf("%w: %w", errInvalidToken, err)
	}
	userID, err := uuid.Parse(claims.Subject)
	if err != nil || userID == uuid.Nil || claims.Subject != userID.String() {
		return uuid.Nil, errInvalidToken
	}
	return userID, nil
}

type userIDKey struct{}

func WithUserID(ctx context.Context, userID uuid.UUID) context.Context {
	return context.WithValue(ctx, userIDKey{}, userID)
}

func UserID(ctx context.Context) uuid.UUID {
	userID, _ := ctx.Value(userIDKey{}).(uuid.UUID)
	return userID
}
