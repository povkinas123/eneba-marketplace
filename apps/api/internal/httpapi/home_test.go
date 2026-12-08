package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/home"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/category_tiles"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/common"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/hero_banner"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/new_releases"
)

type homeFixture struct {
	layoutError error
	heroError   error
}

func (fixture homeFixture) Layout(context.Context) ([]home.Block, error) {
	return []home.Block{
		{ID: "featured-promotion", Type: "hero_banner", Title: "Featured"},
		{ID: "future-block", Type: "future", Title: "Coming later"},
		{ID: "catalog-deals", Type: "deals", Title: "Deals"},
	}, fixture.layoutError
}

func (fixture homeFixture) HeroBanner(context.Context) ([]hero_banner.Banner, error) {
	return []hero_banner.Banner{
		{Slug: "demo-featured-catalog", Title: "Explore the catalog", ImageURL: "/seed/banners/catalog.png", Href: "/"},
	}, fixture.heroError
}

func (homeFixture) Deals(context.Context) ([]common.Product, error) {
	referencePrice := int64(1999)
	product := fixtureHomeProduct()
	product.ReferencePriceCents = &referencePrice
	return []common.Product{product}, nil
}

func (homeFixture) Bestsellers(context.Context) ([]common.Product, error) {
	return nil, nil
}

func (homeFixture) NewReleases(context.Context) ([]new_releases.Product, error) {
	return []new_releases.Product{{
		Product:    fixtureHomeProduct(),
		ReleasedOn: time.Date(2026, 12, 8, 0, 0, 0, 0, time.UTC),
	}}, nil
}

func (homeFixture) CategoryTiles(context.Context) ([]category_tiles.Tile, error) {
	return []category_tiles.Tile{{Slug: "demo-steam", Title: "Steam games"}}, nil
}

func fixtureHomeProduct() common.Product {
	return common.Product{
		Slug: "demo-game", Name: "Demo Game", Platform: "Steam", Region: "Global", PriceCents: 1099,
	}
}

func TestHomeRoutes(t *testing.T) {
	router, spec := New(homeFixture{}, nil, nil, nil, nil, Authentication{})
	for _, test := range []struct {
		path        string
		operationID string
		wantJSON    string
	}{
		{"/v1/home", "homeLayout", `{"blocks":[{"id":"featured-promotion","type":"hero_banner","title":"Featured"},{"id":"future-block","type":"future","title":"Coming later"},{"id":"catalog-deals","type":"deals","title":"Deals"}]}`},
		{"/v1/home/blocks/hero_banner", "homeHeroBanner", `{"banners":[{"id":"demo-featured-catalog","title":"Explore the catalog","image_url":"/seed/banners/catalog.png","href":"/"}]}`},
		{"/v1/home/blocks/deals", "homeDeals", `{"products":[{"slug":"demo-game","name":"Demo Game","platform":"Steam","region":"Global","image_url":null,"price_cents":1099,"currency":"EUR","msrp_cents":1999}]}`},
		{"/v1/home/blocks/bestsellers", "homeBestsellers", `{"products":[]}`},
		{"/v1/home/blocks/new_releases", "homeNewReleases", `{"products":[{"slug":"demo-game","name":"Demo Game","platform":"Steam","region":"Global","image_url":null,"price_cents":1099,"currency":"EUR","released_on":"2026-12-08"}]}`},
		{"/v1/home/blocks/category_tiles", "homeCategoryTiles", `{"tiles":[{"id":"demo-steam","title":"Steam games"}]}`},
	} {
		t.Run(test.operationID, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, test.path, nil))
			if response.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200: %s", response.Code, response.Body)
			}

			var body, want any
			if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal([]byte(test.wantJSON), &want); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(body, want) {
				t.Errorf("response = %s, want %s", response.Body, test.wantJSON)
			}

			path := spec.Paths[test.path]
			if path == nil || path.Get == nil || path.Get.OperationID != test.operationID {
				t.Fatalf("missing OpenAPI operation %q for %s", test.operationID, test.path)
			}
			if _, ok := path.Get.Responses["503"]; !ok {
				t.Errorf("OpenAPI operation %q is missing the 503 response", test.operationID)
			}
		})
	}
}

func TestHomeRouteFailures(t *testing.T) {
	const privateError = "private database detail"
	for _, test := range []struct {
		name       string
		path       string
		service    homeService
		wantStatus int
	}{
		{"layout unavailable", "/v1/home", homeFixture{layoutError: errors.New(privateError)}, http.StatusServiceUnavailable},
		{"block unavailable", "/v1/home/blocks/hero_banner", homeFixture{heroError: errors.New(privateError)}, http.StatusServiceUnavailable},
		{"block disabled", "/v1/home/blocks/hero_banner", homeFixture{heroError: home.ErrBlockNotFound}, http.StatusNotFound},
		{"no service during schema export", "/v1/home", nil, http.StatusServiceUnavailable},
	} {
		t.Run(test.name, func(t *testing.T) {
			router, _ := New(test.service, nil, nil, nil, nil, Authentication{})
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, test.path, nil))
			if response.Code != test.wantStatus {
				t.Fatalf("status = %d, want %d: %s", response.Code, test.wantStatus, response.Body)
			}
			if strings.Contains(response.Body.String(), privateError) {
				t.Errorf("response exposed an internal failure: %s", response.Body)
			}

			if test.service != nil {
				response = httptest.NewRecorder()
				router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/home/blocks/deals", nil))
				if response.Code != http.StatusOK {
					t.Errorf("healthy block status = %d, want 200", response.Code)
				}
			}
		})
	}
}
