package httpapi

import (
	"context"
	"log/slog"
	"unicode/utf8"

	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"eneba.local/monorepo/apps/api/internal/features/search"
	"github.com/danielgtaylor/huma/v2"
)

type searchService interface {
	Suggest(context.Context, string, int32) ([]search.Suggestion, error)
	Correction(context.Context, string) (*string, error)
}

type searchSuggestInput struct {
	Query string `query:"q" required:"true" doc:"Search term, from 2 to 100 characters after normalization"`
}

type searchProductsInput struct {
	CatalogFilterInput
	Query    string `query:"q" required:"true" doc:"Search term, from 2 to 100 characters after normalization"`
	Page     int32  `query:"page" default:"1" minimum:"1" maximum:"1000000"`
	PageSize int32  `query:"page_size" default:"24" minimum:"1" maximum:"100"`
	Sort     string `query:"sort" default:"relevance" enum:"relevance,name_asc,price_asc,price_desc,newest"`
}

type SearchSuggestion struct {
	Slug     string `json:"slug"`
	Name     string `json:"name"`
	Platform string `json:"platform"`
	Region   string `json:"region"`
}

type SearchSuggestions struct {
	Suggestions []SearchSuggestion `json:"suggestions" nullable:"false"`
}

type SearchProductPage struct {
	CatalogProductPage
	DidYouMean *string `json:"did_you_mean"`
}

type searchSuggestOutput struct {
	Body SearchSuggestions
}

type searchProductsOutput struct {
	Body SearchProductPage
}

func searchTerm(query string) (string, error) {
	if !utf8.ValidString(query) {
		return "", huma.Error422UnprocessableEntity("Invalid search query", &huma.ErrorDetail{
			Location: "query.q", Message: "must use valid UTF-8",
		})
	}
	term := search.NormalizeTerm(query)
	length := utf8.RuneCountInString(term)
	if length < 2 || length > 100 {
		return "", huma.Error422UnprocessableEntity("Invalid search query", &huma.ErrorDetail{
			Location: "query.q", Message: "must contain between 2 and 100 characters after normalization",
		})
	}
	return term, nil
}

func registerSearch(api huma.API, catalogStore catalogService, service searchService) {
	huma.Get(api, "/v1/search/suggest", func(ctx context.Context, input *searchSuggestInput) (*searchSuggestOutput, error) {
		term, err := searchTerm(input.Query)
		if err != nil {
			return nil, err
		}
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Search is unavailable")
		}
		rows, err := service.Suggest(ctx, term, 6)
		if err != nil {
			slog.ErrorContext(ctx, "Suggest products", "error", err)
			return nil, huma.Error503ServiceUnavailable("Search is unavailable")
		}
		suggestions := make([]SearchSuggestion, 0, len(rows))
		for _, row := range rows {
			suggestions = append(suggestions, SearchSuggestion{
				Slug: row.Slug, Name: row.Name, Platform: row.Platform, Region: row.Region,
			})
		}
		return &searchSuggestOutput{Body: SearchSuggestions{Suggestions: suggestions}}, nil
	}, catalogOperation("suggestProducts", "Suggest catalog products"))

	huma.Get(api, "/v1/search", func(ctx context.Context, input *searchProductsInput) (*searchProductsOutput, error) {
		term, err := searchTerm(input.Query)
		if err != nil {
			return nil, err
		}
		filters, err := input.filters()
		if err != nil {
			return nil, err
		}
		if catalogStore == nil || service == nil {
			return nil, huma.Error503ServiceUnavailable("Search is unavailable")
		}
		page, err := catalogStore.ListProducts(ctx, catalog.ListQuery{
			Filters: filters, SearchTerm: term, Sort: input.Sort, Page: input.Page, PageSize: input.PageSize,
		})
		if err != nil {
			slog.ErrorContext(ctx, "Find catalog products", "error", err)
			return nil, huma.Error503ServiceUnavailable("Search is unavailable")
		}
		correction, err := service.Correction(ctx, term)
		if err != nil {
			slog.ErrorContext(ctx, "Find search correction", "error", err)
			return nil, huma.Error503ServiceUnavailable("Search is unavailable")
		}
		return &searchProductsOutput{Body: SearchProductPage{
			CatalogProductPage: catalogProductPage(page, input.Page, input.PageSize),
			DidYouMean:         correction,
		}}, nil
	}, catalogOperation("searchProducts", "Search catalog products"))
}
