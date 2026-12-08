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
	"github.com/google/uuid"
)

type catalogFixture struct {
	listQuery    catalog.ListQuery
	facetFilters catalog.Filters
	facetTerm    string
	productSlug  string
	product      catalog.Product
	offerSlug    string
	offers       []catalog.ProductOffer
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

func (fixture *catalogFixture) GetActiveProductOffers(_ context.Context, slug string) ([]catalog.ProductOffer, error) {
	fixture.offerSlug = slug
	return fixture.offers, fixture.err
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
	router, spec := New(nil, fixture, nil, nil, nil, Authentication{})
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
		"/v1/products/{slug}/offers": "listProductOffers",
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
	router, _ := New(nil, fixture, nil, nil, nil, Authentication{})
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
		router, _ := New(nil, service, nil, nil, nil, Authentication{})
		for _, path := range []string{"/v1/products", "/v1/products/facets", "/v1/products/find-me", "/v1/products/find-me/offers"} {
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
		Description: new("A demonstration product"), Gallery: []catalog.ProductImage{{URL: "/demo.webp", Alt: "Demo artwork"}},
		Regions: []catalog.ProductTag{{Code: "europe", Label: "Europe"}}, ActivationSteps: []string{"Redeem your key"},
	}}
	router, spec := New(nil, fixture, nil, nil, nil, Authentication{})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/demo", nil))
	var product CatalogProductDetail
	if err := json.Unmarshal(response.Body.Bytes(), &product); err != nil {
		t.Fatal(err)
	}
	if response.Code != http.StatusOK || fixture.productSlug != "demo" || product.Name != "Demo" ||
		product.PriceCents == nil || *product.PriceCents != 0 || product.Currency != "EUR" ||
		product.Description == nil || *product.Description != "A demonstration product" ||
		!reflect.DeepEqual(product.Gallery, []CatalogProductImage{{URL: "/demo.webp", Alt: "Demo artwork"}}) ||
		!reflect.DeepEqual(product.Regions, []CatalogProductTag{{Code: "europe", Label: "Europe"}}) ||
		!reflect.DeepEqual(product.ActivationSteps, []string{"Redeem your key"}) || product.Genres == nil || len(product.Genres) != 0 {
		t.Errorf("product lookup = %d, slug %q, response %s", response.Code, fixture.productSlug, response.Body)
	}
	for _, path := range []string{"/v1/products/{slug}", "/v1/products/{slug}/offers"} {
		problem := spec.Paths[path].Get.Responses["404"]
		if problem == nil || problem.Content["application/problem+json"] == nil {
			t.Errorf("%s omits a 404 problem from OpenAPI", path)
		}
	}

	fixture.err = catalog.ErrProductNotFound
	for _, path := range []string{"/v1/products/unknown", "/v1/products/unknown/offers"} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
		contentType, _, err := mime.ParseMediaType(response.Header().Get("Content-Type"))
		if response.Code != http.StatusNotFound || err != nil || contentType != "application/problem+json" {
			t.Errorf("GET %s = %d %q %s, want a 404 problem", path, response.Code, contentType, response.Body)
		}
	}
}

func TestCatalogProductOffersRoute(t *testing.T) {
	id := uuid.MustParse("75240b40-06db-42f3-ac12-d321a4cf3115")
	fixture := &catalogFixture{offers: []catalog.ProductOffer{
		{ID: id, PriceCents: 500, Stock: 4, Seller: catalog.OfferSeller{Slug: "demo-seller", Name: "Demo Seller", Rating: new(4.95), Sales: 13}},
		{ID: uuid.New(), PriceCents: 600, Seller: catalog.OfferSeller{Slug: "new-seller", Name: "New Seller"}},
	}}
	router, _ := New(nil, fixture, nil, nil, nil, Authentication{})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/demo/offers", nil))
	var body CatalogProductOffers
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	want := []CatalogProductOffer{
		{ID: id.String(), PriceCents: 500, Currency: "EUR", Stock: 4, Seller: CatalogOfferSeller{Slug: "demo-seller", Name: "Demo Seller", Rating: new(4.95), Sales: 13}},
		{ID: fixture.offers[1].ID.String(), PriceCents: 600, Currency: "EUR", Seller: CatalogOfferSeller{Slug: "new-seller", Name: "New Seller"}},
	}
	if response.Code != http.StatusOK || fixture.offerSlug != "demo" || !reflect.DeepEqual(body.Offers, want) ||
		!strings.Contains(response.Body.String(), `"rating":null`) {
		t.Errorf("offers lookup = %d, slug %q, response %s", response.Code, fixture.offerSlug, response.Body)
	}

	fixture.offers = nil
	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/products/demo/offers", nil))
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if response.Code != http.StatusOK || body.Offers == nil || len(body.Offers) != 0 {
		t.Errorf("empty offers = %d %s, want 200 with an empty array", response.Code, response.Body)
	}
}
