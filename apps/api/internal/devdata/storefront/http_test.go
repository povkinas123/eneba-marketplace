package storefront

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
)

func TestRequestSpacingIncludesRobotsAndRedirect(t *testing.T) {
	base, requests := testOrigin(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/robots.txt":
			_, _ = io.WriteString(w, "User-agent: *\n")
		case "/store/games":
			http.Redirect(w, r, "/store/games/", http.StatusTemporaryRedirect)
		case "/store/games/":
			_, _ = io.WriteString(w, "listing")
		default:
			http.NotFound(w, r)
		}
	})
	pageCache, err := openCache(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer pageCache.close()

	var starts []time.Time
	client := &fetcher{
		origin: base, cache: pageCache, interval: requestInterval,
		http: &http.Client{
			Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				starts = append(starts, time.Now())
				if r.UserAgent() != "CatalogSnapshot/1.0" {
					t.Errorf("User-Agent = %q", r.UserAgent())
				}
				return http.DefaultTransport.RoundTrip(r)
			}),
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	if err := client.loadRobots(ctx); err != nil {
		t.Fatal(err)
	}
	body, err := client.fetch(ctx, "/store/games", maxResponseBytes)
	if err != nil || string(body) != "listing" {
		t.Fatalf("fetch returned %q, %v", body, err)
	}

	requests.assert(t, "/robots.txt", "/store/games", "/store/games/")
	if len(starts) != 3 {
		t.Fatalf("got %d transport requests, want 3", len(starts))
	}
	for i := 1; i < len(starts); i++ {
		// Allow for the time between setting the deadline and entering RoundTrip.
		if gap := starts[i].Sub(starts[i-1]); gap < time.Second-5*time.Millisecond {
			t.Errorf("requests %d and %d started %v apart, want one second or more", i, i+1, gap)
		}
	}
}

func TestCaptureRespectsRobotsForNextListing(t *testing.T) {
	listing := snapshot.Categories()[0].Listing
	next := listing + "?page=2"
	base, requests := testOrigin(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.RequestURI() {
		case "/robots.txt":
			_, _ = fmt.Fprintf(w, "User-agent: *\nDisallow: %s\n", next)
		case listing:
			_, _ = fmt.Fprintf(w, `<link rel="next" href="?page=2"><script id="__APOLLO_STATE__">{"ROOT_QUERY":{%q:{"results":{"edges":[]}}}}</script>`, listingQuery)
		default:
			http.NotFound(w, r)
		}
	})
	err := capture(t.Context(), base, filepath.Join(t.TempDir(), "catalog.json"), t.TempDir(), 0, limits{products: 1, listings: 2})
	if err == nil || !strings.Contains(err.Error(), "robots.txt disallows "+next) {
		t.Fatalf("capture returned %v, want denied pagination", err)
	}
	requests.assert(t, "/robots.txt", listing)
}

func TestCapturePausesAfterRateLimitAndPreservesOutput(t *testing.T) {
	previousLocal := time.Local
	local := time.FixedZone("test local", 2*60*60)
	time.Local = local
	t.Cleanup(func() { time.Local = previousLocal })

	listing := snapshot.Categories()[0].Listing
	retryAt := time.Now().UTC().Truncate(time.Second).Add(2 * time.Minute)
	retryDisplay := retryAt.In(local).Format(time.RFC3339)
	base, requests := testOrigin(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/robots.txt":
			_, _ = io.WriteString(w, "User-agent: *\n")
		case listing:
			w.Header().Set("Retry-After", retryAt.Format(http.TimeFormat))
			http.Error(w, "too many requests", http.StatusTooManyRequests)
		default:
			http.NotFound(w, r)
		}
	})

	path := filepath.Join(t.TempDir(), "catalog.json")
	const previousOutput = "previous snapshot\n"
	if err := os.WriteFile(path, []byte(previousOutput), 0o600); err != nil {
		t.Fatal(err)
	}
	cacheDir := t.TempDir()
	budget := limits{products: 1, listings: 1}
	err := capture(t.Context(), base, path, cacheDir, 0, budget)
	if err == nil || !strings.Contains(err.Error(), "HTTP 429; resume after "+retryDisplay) {
		t.Fatalf("capture returned %v, want HTTP 429 with local retry time %s", err, retryDisplay)
	}
	checkpointPath := filepath.Join(cacheDir, "checkpoint.json")
	checkpointBytes, err := os.ReadFile(checkpointPath)
	if err != nil {
		t.Fatal(err)
	}
	var saved checkpoint
	if err := json.Unmarshal(checkpointBytes, &saved); err != nil {
		t.Fatal(err)
	}
	if saved.StartedAt.IsZero() || !saved.RetryAfter.Equal(retryAt) {
		t.Errorf("checkpoint %+v did not preserve the run and its retry deadline %s", saved, retryAt)
	}
	err = capture(t.Context(), base, path, cacheDir, 0, budget)
	if err == nil || !strings.Contains(err.Error(), "storefront paused this capture until "+retryDisplay) {
		t.Fatalf("immediate retry returned %v, want paused checkpoint with local retry time %s", err, retryDisplay)
	}
	currentCheckpoint, err := os.ReadFile(checkpointPath)
	if err != nil || !bytes.Equal(currentCheckpoint, checkpointBytes) {
		t.Fatalf("immediate retry changed the checkpoint to %q, read error %v", currentCheckpoint, err)
	}
	got, err := os.ReadFile(path)
	if err != nil || string(got) != previousOutput {
		t.Fatalf("existing output changed to %q, read error %v", got, err)
	}
	requests.assert(t, "/robots.txt", listing)
}

func TestCaptureResumesFromSuccessfulPageCache(t *testing.T) {
	categories := snapshot.Categories()
	responses := make(map[string][]byte)
	for _, category := range categories {
		detail, listingBody, detailBody := captureTestPages(t, category)
		responses[category.Listing] = listingBody
		responses[detail] = detailBody
	}
	secondListing := categories[1].Listing
	var attempts atomic.Int32
	base, requests := testOrigin(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/robots.txt" {
			_, _ = io.WriteString(w, "User-agent: *\n")
			return
		}
		if r.URL.Path == secondListing && attempts.Add(1) == 1 {
			http.NotFound(w, r)
			return
		}
		body, ok := responses[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(body)
	})

	path := filepath.Join(t.TempDir(), "catalog.json")
	cacheDir := t.TempDir()
	budget := limits{products: 1, listings: 1, details: len(categories)}
	err := capture(t.Context(), base, path, cacheDir, 0, budget)
	if err == nil || !strings.Contains(err.Error(), "HTTP 404") {
		t.Fatalf("first capture returned %v, want controlled failure", err)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("failed capture created output, stat error %v", err)
	}
	wantRequests := []string{"/robots.txt", categories[0].Listing, testProductRoute(categories[0]), secondListing}

	if err := capture(t.Context(), base, path, cacheDir, 0, budget); err != nil {
		t.Fatal(err)
	}
	wantRequests = append(wantRequests, "/robots.txt")
	for _, category := range categories[1:] {
		wantRequests = append(wantRequests, category.Listing, testProductRoute(category))
	}
	requests.assert(t, wantRequests...)

	got, err := snapshot.Read(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.Source != snapshot.Eneba || len(got.Products) != len(categories) || len(got.Offers) != len(categories) {
		t.Fatalf("resumed capture wrote %d products and %d offers from %q", len(got.Products), len(got.Offers), got.Source)
	}
}

const listingQuery = `search({"context":{"country":"LT","language":"en","region":"lithuania"},"price":{"currency":"EUR"}})`

func testProductRoute(category snapshot.Category) string { return "/test-" + category.Slug }

func captureTestPages(t *testing.T, category snapshot.Category) (string, []byte, []byte) {
	t.Helper()
	route := testProductRoute(category)
	slug := strings.TrimPrefix(route, "/")
	kind, platform := "GAME", category.Platform
	if platform == "" {
		kind, platform = "GIFTCARD", "Gift Card"
	}
	productRef := map[string]string{"__ref": "Product::" + slug}
	state := map[string]any{
		"Product::" + slug: map[string]any{
			"shortId": slug,
			"slug":    slug,
			"name":    "Test " + category.Title,
			"type":    map[string]string{"value": kind},
			"drm":     map[string]string{"slug": category.Slug, "name": platform},
			"regions": []map[string]string{{"code": "global", "name": "Global"}},
			"cheapestAuction": map[string]any{
				"id":                        "offer-" + slug,
				"merchant":                  map[string]string{"slug": "test-seller", "displayName": "Test Seller"},
				`price({"currency":"EUR"})`: map[string]any{"amount": 4900, "currency": "EUR"},
			},
		},
	}
	encodePage := func(key string, value any) []byte {
		state["ROOT_QUERY"] = map[string]any{key: value}
		payload, err := json.Marshal(state)
		if err != nil {
			t.Fatal(err)
		}
		body := append([]byte(`<script id="__APOLLO_STATE__" type="application/json">`), payload...)
		return append(body, []byte("</script>")...)
	}
	listing := encodePage(listingQuery, map[string]any{"results": map[string]any{
		"edges": []map[string]any{{"node": productRef}},
	}})
	detailKey := fmt.Sprintf(`product({"context":{"country":"LT","language":"en","region":"lithuania"},"slug":%q})`, slug)
	return route, listing, encodePage(detailKey, productRef)
}

type testRequests struct {
	mu     sync.Mutex
	routes []string
}

func (log *testRequests) assert(t *testing.T, want ...string) {
	t.Helper()
	log.mu.Lock()
	defer log.mu.Unlock()
	if !slices.Equal(log.routes, want) {
		t.Errorf("requested routes = %v, want %v", log.routes, want)
	}
}

func testOrigin(t *testing.T, handler http.HandlerFunc) (*url.URL, *testRequests) {
	t.Helper()
	log := &testRequests{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		log.mu.Lock()
		log.routes = append(log.routes, r.URL.RequestURI())
		log.mu.Unlock()
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	base, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	return base, log
}

type transportFunc func(*http.Request) (*http.Response, error)

func (transport transportFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return transport(r)
}
