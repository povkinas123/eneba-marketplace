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

	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/features/search"
)

type searchFixture struct {
	suggestTerm    string
	correctionTerm string
	limit          int32
	suggestions    []search.Suggestion
	hint           *string
	err            error
}

func (fixture *searchFixture) Suggest(_ context.Context, term string, limit int32) ([]search.Suggestion, error) {
	fixture.suggestTerm = term
	fixture.limit = limit
	return fixture.suggestions, fixture.err
}

func (fixture *searchFixture) Correction(_ context.Context, term string) (*string, error) {
	fixture.correctionTerm = term
	return fixture.hint, fixture.err
}

func TestSearchRoutes(t *testing.T) {
	catalogData := &catalogFixture{}
	searchData := &searchFixture{
		suggestions: []search.Suggestion{{
			Slug: "elden-ring", Name: "Elden Ring", Platform: "Steam", Region: "Europe",
		}},
		hint: new("Elden Ring"),
	}
	router, spec := New(nil, catalogData, searchData, nil, nil, Authentication{})

	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/search/suggest?q=+ELDN++RING+", nil))
	var suggestions SearchSuggestions
	if err := json.Unmarshal(response.Body.Bytes(), &suggestions); err != nil {
		t.Fatal(err)
	}
	if response.Code != http.StatusOK || searchData.suggestTerm != "eldn ring" || searchData.limit != 6 ||
		len(suggestions.Suggestions) != 1 || suggestions.Suggestions[0].Slug != "elden-ring" {
		t.Errorf("suggest = %d, term %q, limit %d, response %s",
			response.Code, searchData.suggestTerm, searchData.limit, response.Body)
	}
	if catalogData.listCalls != 0 {
		t.Error("suggestion endpoint loaded the paginated catalog")
	}

	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet,
		"/v1/search?q=eldn+ring&platform=Steam&platform=PlayStation&region=europe&max_price_cents=0", nil))
	wantFilters := catalog.Filters{
		Platform: []string{"PlayStation", "Steam"}, Region: []string{"europe"}, MaxPriceCents: new(int64(0)),
	}
	wantQuery := catalog.ListQuery{
		Filters: wantFilters, SearchTerm: "eldn ring", Sort: "relevance", Page: 1, PageSize: 24,
	}
	if response.Code != http.StatusOK || !reflect.DeepEqual(catalogData.listQuery, wantQuery) ||
		searchData.correctionTerm != "eldn ring" {
		t.Errorf("search = %d, query %+v, correction term %q, response %s",
			response.Code, catalogData.listQuery, searchData.correctionTerm, response.Body)
	}
	var result SearchProductPage
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Total != 1 || len(result.Products) != 1 || result.PageSize != 24 ||
		result.DidYouMean == nil || *result.DidYouMean != "Elden Ring" {
		t.Errorf("unexpected search response: %s", response.Body)
	}

	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet,
		"/v1/search?q=ring&sort=price_asc&page=2&page_size=36", nil))
	if response.Code != http.StatusOK || catalogData.listQuery.SearchTerm != "ring" ||
		catalogData.listQuery.Sort != "price_asc" || catalogData.listQuery.Page != 2 || catalogData.listQuery.PageSize != 36 {
		t.Errorf("search sort and pagination = %d, query %+v", response.Code, catalogData.listQuery)
	}

	response = httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet,
		"/v1/products/facets?q=eldn+ring&platform=Steam&platform=PlayStation&region=europe&max_price_cents=0", nil))
	if response.Code != http.StatusOK || catalogData.facetTerm != "eldn ring" ||
		!reflect.DeepEqual(catalogData.facetFilters, wantFilters) {
		t.Errorf("search facet counts = %d, term %q, filters %+v, response %s",
			response.Code, catalogData.facetTerm, catalogData.facetFilters, response.Body)
	}

	for path, operationID := range map[string]string{
		"/v1/search": "searchProducts", "/v1/search/suggest": "suggestProducts",
	} {
		item := spec.Paths[path]
		if item == nil || item.Get == nil || item.Get.OperationID != operationID ||
			item.Get.Responses["200"] == nil || item.Get.Responses["422"] == nil || item.Get.Responses["503"] == nil {
			t.Errorf("incomplete OpenAPI operation for %q", path)
		}
	}
}

func TestSearchQueryValidation(t *testing.T) {
	catalogData, searchData := &catalogFixture{}, &searchFixture{}
	router, _ := New(nil, catalogData, searchData, nil, nil, Authentication{})
	for _, path := range []string{
		"/v1/search",
		"/v1/search?q=+a+",
		"/v1/search?q=" + strings.Repeat("x", 101),
		"/v1/search?q=%FF",
		"/v1/search?q=ring&limit=2",
		"/v1/search?q=ring&sort=popular",
		"/v1/search?q=ring&min_price_cents=100&max_price_cents=0",
		"/v1/search?q=ring&region=&region=europe",
		"/v1/search/suggest",
		"/v1/search/suggest?q=+",
		"/v1/search/suggest?q=ring&limit=2",
	} {
		t.Run(path, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
			if response.Code != http.StatusUnprocessableEntity {
				t.Errorf("invalid search = %d, want 422: %s", response.Code, response.Body)
			}
		})
	}
	if searchData.suggestTerm != "" || searchData.correctionTerm != "" || catalogData.listCalls != 0 {
		t.Error("invalid requests reached search data access")
	}
}

func TestSearchEmptySuggestions(t *testing.T) {
	router, _ := New(nil, nil, &searchFixture{}, nil, nil, Authentication{})
	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/v1/search/suggest?q=chromelephant", nil))
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"suggestions":[]`) {
		t.Errorf("empty suggestions = %d %s, want a 200 response with an empty array", response.Code, response.Body)
	}
}

func TestSearchFailures(t *testing.T) {
	const privateError = "private SQL detail"
	for _, service := range []searchService{nil, &searchFixture{err: errors.New(privateError)}} {
		router, _ := New(nil, &catalogFixture{}, service, nil, nil, Authentication{})
		for _, path := range []string{"/v1/search?q=ring", "/v1/search/suggest?q=ring"} {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, path, nil))
			if response.Code != http.StatusServiceUnavailable || strings.Contains(response.Body.String(), privateError) {
				t.Errorf("GET %s failure = %d %s, want sanitized 503", path, response.Code, response.Body)
			}
		}
	}
}
