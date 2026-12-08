package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"unicode"

	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"github.com/danielgtaylor/huma/v2"
)

type catalogService interface {
	ListProducts(context.Context, catalog.ListQuery) (catalog.ProductPage, error)
	FacetCounts(context.Context, catalog.Filters) (catalog.Facets, error)
	FacetCountsForSearch(context.Context, catalog.Filters, string) (catalog.Facets, error)
	GetActiveProductBySlug(context.Context, string) (catalog.Product, error)
}

// A query value of zero is a price bound. Huma's parameter wrapper tracks
// whether a non-pointer numeric parameter was supplied.
type optionalCatalogPrice struct {
	value int64
	set   bool
}

func (price optionalCatalogPrice) Schema(registry huma.Registry) *huma.Schema {
	return huma.SchemaFromType(registry, reflect.TypeFor[int64]())
}

func (price *optionalCatalogPrice) Receiver() reflect.Value {
	return reflect.ValueOf(&price.value).Elem()
}

func (price *optionalCatalogPrice) OnParamSet(isSet bool, _ any) {
	price.set = isSet
}

func (price optionalCatalogPrice) bound() *int64 {
	if !price.set {
		return nil
	}
	return &price.value
}

type CatalogFilterInput struct {
	Platform      []string             `query:"platform,explode" maxItems:"20" minLength:"1" maxLength:"100" doc:"Exact platform labels, including case and punctuation"`
	Region        []string             `query:"region,explode" maxItems:"20" maxLength:"64" pattern:"^[a-z0-9]+([-_][a-z0-9]+)*$"`
	Genre         []string             `query:"genre,explode" maxItems:"20" maxLength:"64" pattern:"^[a-z0-9]+([-_][a-z0-9]+)*$"`
	Type          []string             `query:"type,explode" maxItems:"20" enum:"game,gift_card"`
	MinPriceCents optionalCatalogPrice `query:"min_price_cents" minimum:"0" maximum:"9007199254740991" doc:"Inclusive minimum in EUR cents"`
	MaxPriceCents optionalCatalogPrice `query:"max_price_cents" minimum:"0" maximum:"9007199254740991" doc:"Inclusive maximum in EUR cents"`
}

func (*CatalogFilterInput) Resolve(ctx huma.Context) []error {
	url := ctx.URL()
	query := url.Query()
	// Huma treats an empty first query value as absent, which would otherwise
	// drop the remaining values of the same repeated filter.
	for _, field := range []string{"platform", "region", "genre", "type"} {
		if slices.Contains(query[field], "") {
			return []error{&huma.ErrorDetail{Location: "query." + field, Message: "filter values must be nonempty"}}
		}
	}
	return nil
}

type catalogProductsInput struct {
	CatalogFilterInput
	Page     int32  `query:"page" default:"1" minimum:"1" maximum:"1000000"`
	PageSize int32  `query:"page_size" default:"24" minimum:"1" maximum:"100"`
	Sort     string `query:"sort" default:"name_asc" enum:"name_asc,price_asc,price_desc,newest"`
}

type catalogFacetsInput struct {
	CatalogFilterInput
	Query string `query:"q" doc:"Limit facet counts to products matching this search term"`
}

type catalogProductInput struct {
	Slug string `path:"slug"`
}

type CatalogProduct struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	Platform   string  `json:"platform"`
	Region     string  `json:"region"`
	Type       *string `json:"type"`
	ImageURL   *string `json:"image_url"`
	PriceCents *int64  `json:"price_cents" minimum:"0" doc:"Cheapest stocked active offer, or null when sold out"`
	Currency   string  `json:"currency" enum:"EUR"`
}

type CatalogFacetOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
	Count int64  `json:"count" minimum:"0"`
}

type CatalogPriceFacet struct {
	MinCents *int64 `json:"min_cents" minimum:"0"`
	MaxCents *int64 `json:"max_cents" minimum:"0"`
}

type CatalogFacets struct {
	Platform []CatalogFacetOption `json:"platform" nullable:"false"`
	Region   []CatalogFacetOption `json:"region" nullable:"false"`
	Genre    []CatalogFacetOption `json:"genre" nullable:"false"`
	Type     []CatalogFacetOption `json:"type" nullable:"false"`
	Price    CatalogPriceFacet    `json:"price"`
	Total    int64                `json:"total" minimum:"0"`
}

type CatalogProductPage struct {
	Products []CatalogProduct `json:"products" nullable:"false"`
	Page     int32            `json:"page" minimum:"1"`
	PageSize int32            `json:"page_size" minimum:"1"`
	Total    int64            `json:"total" minimum:"0"`
	Facets   CatalogFacets    `json:"facets"`
}

type catalogProductsOutput struct {
	Body CatalogProductPage
}

type catalogFacetsOutput struct {
	Body CatalogFacets
}

type catalogProductOutput struct {
	Body CatalogProduct
}

func (input CatalogFilterInput) filters() (catalog.Filters, error) {
	for _, platform := range input.Platform {
		if strings.TrimSpace(platform) != platform || strings.ContainsFunc(platform, func(r rune) bool { return !unicode.IsPrint(r) }) {
			return catalog.Filters{}, huma.Error422UnprocessableEntity("Invalid catalog filter", &huma.ErrorDetail{
				Location: "query.platform",
				Message:  "expected a trimmed printable platform label",
			})
		}
	}
	minimum, maximum := input.MinPriceCents.bound(), input.MaxPriceCents.bound()
	if minimum != nil && maximum != nil && *minimum > *maximum {
		return catalog.Filters{}, huma.Error422UnprocessableEntity("Invalid catalog price range", &huma.ErrorDetail{
			Location: "query.max_price_cents",
			Message:  "must be greater than or equal to min_price_cents",
		})
	}

	slices.Sort(input.Platform)
	slices.Sort(input.Region)
	slices.Sort(input.Genre)
	slices.Sort(input.Type)
	return catalog.Filters{
		Platform:      slices.Compact(input.Platform),
		Region:        slices.Compact(input.Region),
		Genre:         slices.Compact(input.Genre),
		Type:          slices.Compact(input.Type),
		MinPriceCents: minimum,
		MaxPriceCents: maximum,
	}, nil
}

func registerCatalog(api huma.API, service catalogService) {
	huma.Get(api, "/v1/products", func(ctx context.Context, input *catalogProductsInput) (*catalogProductsOutput, error) {
		filters, err := input.filters()
		if err != nil {
			return nil, err
		}
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		page, err := service.ListProducts(ctx, catalog.ListQuery{
			Filters: filters, Sort: input.Sort, Page: input.Page, PageSize: input.PageSize,
		})
		if err != nil {
			slog.ErrorContext(ctx, "List catalog products", "error", err)
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}

		return &catalogProductsOutput{Body: catalogProductPage(page, input.Page, input.PageSize)}, nil
	}, catalogOperation("listProducts", "List catalog products"))

	huma.Get(api, "/v1/products/facets", func(ctx context.Context, input *catalogFacetsInput) (*catalogFacetsOutput, error) {
		filters, err := input.filters()
		if err != nil {
			return nil, err
		}
		var term string
		if input.Query != "" {
			term, err = searchTerm(input.Query)
			if err != nil {
				return nil, err
			}
		}
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		var facets catalog.Facets
		if term == "" {
			facets, err = service.FacetCounts(ctx, filters)
		} else {
			facets, err = service.FacetCountsForSearch(ctx, filters, term)
		}
		if err != nil {
			slog.ErrorContext(ctx, "Count catalog facets", "error", err)
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		return &catalogFacetsOutput{Body: catalogFacets(facets)}, nil
	}, catalogOperation("getProductFacets", "Get catalog facet counts"))

	huma.Get(api, "/v1/products/{slug}", func(ctx context.Context, input *catalogProductInput) (*catalogProductOutput, error) {
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		product, err := service.GetActiveProductBySlug(ctx, input.Slug)
		if errors.Is(err, catalog.ErrProductNotFound) {
			return nil, huma.Error404NotFound("Product not found")
		}
		if err != nil {
			slog.ErrorContext(ctx, "Get catalog product", "error", err)
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		return &catalogProductOutput{Body: catalogProduct(catalog.ProductListing{
			Slug: product.Slug, Name: product.Name, Platform: product.Platform, Region: product.Region,
			Type: product.Type, ImageURL: product.ImageURL, PriceCents: product.LowestPriceCents,
		})}, nil
	}, func(op *huma.Operation) {
		catalogOperation("getProduct", "Get an active catalog product")(op)
		op.Errors = append(op.Errors, http.StatusNotFound)
	})
}

func catalogProductPage(page catalog.ProductPage, number, size int32) CatalogProductPage {
	products := make([]CatalogProduct, 0, len(page.Products))
	for _, product := range page.Products {
		products = append(products, catalogProduct(product))
	}
	return CatalogProductPage{
		Products: products, Page: number, PageSize: size, Total: page.Total, Facets: catalogFacets(page.Facets),
	}
}

func catalogProduct(product catalog.ProductListing) CatalogProduct {
	return CatalogProduct{
		Slug: product.Slug, Name: product.Name, Platform: product.Platform, Region: product.Region,
		Type: product.Type, ImageURL: product.ImageURL, PriceCents: product.PriceCents, Currency: "EUR",
	}
}

func catalogOperation(id, summary string) func(*huma.Operation) {
	return func(op *huma.Operation) {
		op.OperationID = id
		op.Summary = summary
		op.RejectUnknownQueryParameters = true
		op.Errors = []int{http.StatusUnprocessableEntity, http.StatusServiceUnavailable}
	}
}

func catalogFacets(facets catalog.Facets) CatalogFacets {
	return CatalogFacets{
		Platform: catalogFacetOptions(facets.Platform),
		Region:   catalogFacetOptions(facets.Region),
		Genre:    catalogFacetOptions(facets.Genre),
		Type:     catalogFacetOptions(facets.Type),
		Price:    CatalogPriceFacet{MinCents: facets.MinPriceCents, MaxCents: facets.MaxPriceCents},
		Total:    facets.Total,
	}
}

func catalogFacetOptions(options []catalog.FacetOption) []CatalogFacetOption {
	result := make([]CatalogFacetOption, 0, len(options))
	for _, option := range options {
		result = append(result, CatalogFacetOption(option))
	}
	return result
}
