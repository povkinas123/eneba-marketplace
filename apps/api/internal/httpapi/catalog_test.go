package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"eneba.local/monorepo/apps/api/internal/features/catalog"
)

type catalogFixture struct {
	listQuery    catalog.ListQuery
	facetFilters catalog.Filters
	facetTerm    string
	productSlug  string
	product      catalog.Product
	listCalls    int
	facetCalls   int
	err          error
}

func (fixture *catalogFixture) ListProducts(_ context.Context, query catalog.ListQuery) (catalog.ProductPage, error) {
	fixture.listQuery = query
	fixture.listCalls++
	facets := catalogFixtureFacets()
	return catalog.ProductPage{
		Products: []catalog.ProductListing{{
			Slug: "demo", Name: "Demo", Platform: "Gift Card", Region: "Europe", Type: new("gift_card"),
		}},
		Total: facets.Total, Facets: facets,
	}, fixture.err
}

func (fixture *catalogFixture) FacetCounts(_ context.Context, filters catalog.Filters) (catalog.Facets, error) {
	fixture.facetFilters = filters
	fixture.facetCalls++
	return catalogFixtureFacets(), fixture.err
}

func (fixture *catalogFixture) FacetCountsForSearch(ctx context.Context, filters catalog.Filters, term string) (catalog.Facets, error) {
	fixture.facetTerm = term
	return fixture.FacetCounts(ctx, filters)
}

func (fixture *catalogFixture) GetActiveProductBySlug(_ context.Context, slug string) (catalog.Product, error) {
	fixture.productSlug = slug
	return fixture.product, fixture.err
}

func catalogFixtureFacets() catalog.Facets {
	return catalog.Facets{
		Platform:      []catalog.FacetOption{{Value: "Gift Card", Label: "Gift Card", Count: 1}},
		MinPriceCents: new(int64(0)),
		MaxPriceCents: new(int64(1200)),
		Total:         1,
	}
}

func TestCatalogRoutes(t *testing.T) {
	fixture := &catalogFixture{}
	router, spec := New(nil, fixture, nil)
	const filterQuery = "platform=Steam&platform=Gift+Card&platform=Steam&region=europe&genre=strategy&type=gift_card&max_price_cents=0"
	want := catalog.Filters{
		Platform: []string{"Gift Card", "Steam"}, Region: []string{"europe"}, Genre: []string{"strategy"},
		Type: []string{"gift_card"}, MaxPriceCents: new(int64(0)),
	}

	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products?"+filterQuery+"&page=2&page_size=36&sort=price_desc", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("products status = %d, want 200: %s", response.Code, response.Body)
	}
	if !reflect.DeepEqual(fixture.listQuery, catalog.ListQuery{Filters: want, Sort: "price_desc", Page: 2, PageSize: 36}) {
		t.Errorf("list query = %+v, want supplied filters, sort and pagination", fixture.listQuery)
	}
	var products CatalogProductPage
	if err := json.Unmarshal(response.Body.Bytes(), &products); err != nil {
		t.Fatal(err)
	}
	if len(products.Products) != 1 || products.Products[0].PriceCents != nil || products.Products[0].Currency != "EUR" ||
		products.Page != 2 || products.PageSize != 36 || products.Total != 1 || len(products.Facets.Platform) != 1 ||
		products.Facets.Region == nil {
		t.Errorf("products response = %s", response.Body)
	}

	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/facets?"+filterQuery, nil))
	if response.Code != http.StatusOK {
		t.Fatalf("facets status = %d, want 200: %s", response.Code, response.Body)
	}
	if !reflect.DeepEqual(fixture.facetFilters, want) || fixture.listCalls != 1 || fixture.facetCalls != 1 {
		t.Errorf("facet request did not dispatch filters independently: %+v", fixture)
	}
	var facetBody CatalogFacets
	if err := json.Unmarshal(response.Body.Bytes(), &facetBody); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(facetBody, products.Facets) || strings.Contains(response.Body.String(), "products") {
		t.Errorf("facets-only response = %s, want only the initial facet response", response.Body)
	}

	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products", nil))
	if response.Code != http.StatusOK || !reflect.DeepEqual(fixture.listQuery, catalog.ListQuery{Page: 1, PageSize: 24, Sort: "name_asc"}) {
		t.Errorf("default status = %d, query = %+v", response.Code, fixture.listQuery)
	}

	for path, operationID := range map[string]string{
		"/v1/products": "listProducts", "/v1/products/facets": "getProductFacets", "/v1/products/{slug}": "getProduct",
	} {
		item := spec.Paths[path]
		if item == nil || item.Get == nil || item.Get.OperationID != operationID ||
			item.Get.Responses["200"] == nil || item.Get.Responses["422"] == nil || item.Get.Responses["503"] == nil {
			t.Errorf("incomplete OpenAPI operation for %q", path)
		}
	}
}

func TestCatalogQueryValidation(t *testing.T) {
	fixture := &catalogFixture{}
	router, _ := New(nil, fixture, nil)
	for _, target := range []string{
		"/v1/products?page=0",
		"/v1/products?page=1000001",
		"/v1/products?page_size=101",
		"/v1/products?sort=popular",
		"/v1/products?min_price_cents=1.5",
		"/v1/products?max_price_cents=-1",
		"/v1/products?max_price_cents=9007199254740992",
		"/v1/products?min_price_cents=1&max_price_cents=0",
		"/v1/products?region=Not+Valid",
		"/v1/products?genre=spaced+genre",
		"/v1/products?type=software",
		"/v1/products?platform=+Gift+Card",
		"/v1/products?platform=Steam%0A",
		"/v1/products?platform=&platform=Steam",
		"/v1/products/facets?region=&region=europe",
		"/v1/products?platform=" + strings.Repeat("x", 101),
		"/v1/products?" + strings.Repeat("platform=Steam&", 20) + "platform=Xbox",
		"/v1/products/facets?page=2",
		"/v1/products?q=ring",
		"/v1/products/facets?q=a",
	} {
		t.Run(target, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, target, nil))
			contentType, _, err := mime.ParseMediaType(response.Header().Get("Content-Type"))
			if response.Code != http.StatusUnprocessableEntity || err != nil || contentType != "application/problem+json" {
				t.Errorf("response = %d %q %s, want a 422 problem", response.Code, contentType, response.Body)
			}
		})
	}
	if fixture.listCalls != 0 || fixture.facetCalls != 0 {
		t.Errorf("invalid requests reached catalog service: %+v", fixture)
	}
}

func TestCatalogFailures(t *testing.T) {
	const internalMessage = "private database detail"
	for _, service := range []catalogService{nil, &catalogFixture{err: errors.New(internalMessage)}} {
		router, _ := New(nil, service, nil)
		for _, path := range []string{"/v1/products", "/v1/products/facets", "/v1/products/find-me"} {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
			if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), internalMessage) {
				t.Errorf("GET %s failure = %d %s, want sanitized 503", path, response.Code, response.Body)
			}
		}
	}
}

func TestCatalogProductRoute(t *testing.T) {
	fixture := &catalogFixture{product: catalog.Product{
		Slug: "demo", Name: "Demo", Platform: "Steam", Region: "Europe", Type: new("game"), LowestPriceCents: new(int64(0)),
	}}
	router, spec := New(nil, fixture, nil)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/demo", nil))
	var product CatalogProduct
	if err := json.Unmarshal(response.Body.Bytes(), &product); err != nil {
		t.Fatal(err)
	}
	if response.Code != http.StatusOK || fixture.productSlug != "demo" || product.Name != "Demo" ||
		product.PriceCents == nil || *product.PriceCents != 0 || product.Currency != "EUR" {
		t.Errorf("product lookup = %d, slug %q, response %s", response.Code, fixture.productSlug, response.Body)
	}
	if spec.Paths["/v1/products/{slug}"].Get.Responses["404"] == nil {
		t.Error("product lookup omits 404 from OpenAPI")
	}

	fixture.err = catalog.ErrProductNotFound
	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/unknown", nil))
	if response.Code != http.StatusNotFound {
		t.Errorf("missing active product = %d, want 404: %s", response.Code, response.Body)
	}
}
