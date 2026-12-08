package httpapi

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/platform/authn"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func TestCartJWTProtection(t *testing.T) {
	const audience = "eneba-api"
	const issuer = "https://shop.example"
	const kid = "current-key"
	publicKey, privateKey, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	jwks := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		err := json.NewEncoder(w).Encode(map[string][]map[string]string{
			"keys": {{
				"kid": kid,
				"kty": "OKP",
				"crv": "Ed25519",
				"alg": "EdDSA",
				"x":   base64.RawURLEncoding.EncodeToString(publicKey),
			}},
		})
		if err != nil {
			t.Error(err)
		}
	}))
	t.Cleanup(jwks.Close)

	verifier, err := authn.New(t.Context(), authn.Config{Issuer: issuer, Audience: audience, JWKSURL: jwks.URL})
	if err != nil {
		t.Fatal(err)
	}
	userID, profileID := uuid.New(), uuid.New()
	fixture := &cartFixture{}
	var resolved int
	router, _ := New(nil, nil, nil, fixture, nil, Authentication{
		VerifyToken: verifier.Verify,
		ResolveProfile: func(ctx context.Context, got uuid.UUID) (uuid.UUID, error) {
			resolved++
			if got != userID || authn.UserID(ctx) != userID {
				t.Errorf("resolved user = %s, context user = %s, want %s", got, authn.UserID(ctx), userID)
			}
			return profileID, nil
		},
	})
	now := time.Now()
	claims := jwt.RegisteredClaims{
		Issuer: issuer, Audience: jwt.ClaimStrings{audience}, Subject: userID.String(),
		ExpiresAt: jwt.NewNumericDate(now.Add(time.Minute)),
	}
	sign := func(claims jwt.RegisteredClaims, keyID string, method jwt.SigningMethod, key any) string {
		t.Helper()
		token := jwt.NewWithClaims(method, claims)
		if keyID != "" {
			token.Header["kid"] = keyID
		}
		raw, err := token.SignedString(key)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	send := func(authorization string) *httptest.ResponseRecorder {
		t.Helper()
		request := httptest.NewRequest(http.MethodGet, "/v1/cart", nil)
		request.Header.Set("Authorization", authorization)
		request.Header.Set("X-Profile-ID", profileID.String())
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		return response
	}
	valid := sign(claims, kid, jwt.SigningMethodEdDSA, privateKey)

	expired := claims
	expired.ExpiresAt = jwt.NewNumericDate(now.Add(-time.Minute))
	missingExpiration := claims
	missingExpiration.ExpiresAt = nil
	wrongAudience := claims
	wrongAudience.Audience = jwt.ClaimStrings{"another-service"}
	wrongIssuer := claims
	wrongIssuer.Issuer = "https://another.example"
	wrongSubject := claims
	wrongSubject.Subject = "not-a-uuid"
	parts := strings.Split(valid, ".")
	tamperedSigningInput := parts[0] + "." + base64.RawURLEncoding.EncodeToString([]byte(`{"sub":"changed"}`))
	for name, authorization := range map[string]string{
		"missing":            "",
		"wrong scheme":       "Basic " + valid,
		"expired":            "Bearer " + sign(expired, kid, jwt.SigningMethodEdDSA, privateKey),
		"missing expiration": "Bearer " + sign(missingExpiration, kid, jwt.SigningMethodEdDSA, privateKey),
		"wrong audience":     "Bearer " + sign(wrongAudience, kid, jwt.SigningMethodEdDSA, privateKey),
		"wrong issuer":       "Bearer " + sign(wrongIssuer, kid, jwt.SigningMethodEdDSA, privateKey),
		"wrong subject":      "Bearer " + sign(wrongSubject, kid, jwt.SigningMethodEdDSA, privateKey),
		"wrong algorithm":    "Bearer " + sign(claims, kid, jwt.SigningMethodHS256, []byte("test-secret")),
		"missing kid":        "Bearer " + sign(claims, "", jwt.SigningMethodEdDSA, privateKey),
		"tampered":           "Bearer " + tamperedSigningInput + "." + parts[2],
	} {
		t.Run(name, func(t *testing.T) {
			response := send(authorization)
			if response.Code != http.StatusUnauthorized || response.Header().Get("WWW-Authenticate") != "Bearer" ||
				response.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unverified JWT response = %d, %v, %s", response.Code, response.Header(), response.Body)
			}
		})
	}
	if resolved != 0 {
		t.Fatalf("profile resolved %d times for invalid tokens", resolved)
	}
	if response := send("Bearer " + valid); response.Code != http.StatusOK || fixture.profile != profileID || resolved != 1 {
		t.Fatalf("valid JWT response = %d, %s; profile = %s; resolved = %d", response.Code, response.Body, fixture.profile, resolved)
	}
}
