package catalog

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"eneba.local/monorepo/apps/api/internal/features/catalog/internal/catalogsql"
	"eneba.local/monorepo/apps/api/internal/platform/db"
)

type Filters struct {
	Platform      []string
	Region        []string
	Genre         []string
	Type          []string
	MinPriceCents *int64
	MaxPriceCents *int64
}

type ListQuery struct {
	Filters
	Sort       string
	Page       int32
	PageSize   int32
	SearchTerm string
}

type ProductListing struct {
	Slug       string
	Name       string
	Platform   string
	Region     string
	ImageURL   *string
	Type       *string
	PriceCents *int64
}

type ProductPage struct {
	Products []ProductListing
	Total    int64
	Facets   Facets
}

type Facets struct {
	Platform      []FacetOption
	Region        []FacetOption
	Genre         []FacetOption
	Type          []FacetOption
	MinPriceCents *int64
	MaxPriceCents *int64
	Total         int64
}

type FacetOption struct {
	Value string
	Label string
	Count int64
}

// ListProducts reads the page, total, and initial facets from one database snapshot.
func (s *Store) ListProducts(ctx context.Context, query ListQuery) (ProductPage, error) {
	var page ProductPage
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	err := pgx.BeginTxFunc(ctx, s.pool, options, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		params := facetParams(query.Filters)
		if query.SearchTerm != "" {
			params.SearchTerm = &query.SearchTerm
			if err := db.ConfigureTrigramSearch(ctx, tx); err != nil {
				return err
			}
		}
		facets, err := countFacets(ctx, queries, params)
		if err != nil {
			return err
		}
		page = ProductPage{Products: []ProductListing{}, Total: facets.Total, Facets: facets}
		offset := (int64(query.Page) - 1) * int64(query.PageSize)
		if offset >= facets.Total {
			return nil
		}
		// The requested sort and filters let PostgreSQL plan the listing against
		// the matching indexes and stop pricing rows once the page is filled.
		if params.SearchTerm == nil {
			if _, err := tx.Exec(ctx, "SET LOCAL plan_cache_mode = force_custom_plan"); err != nil {
				return fmt.Errorf("set catalog listing plan mode: %w", err)
			}
		}
		rows, err := queries.ListStoreProducts(ctx, catalogsql.ListStoreProductsParams{
			Platform: params.Platform, Kind: params.Kind, Region: params.Region, Genre: params.Genre,
			MinPriceCents: params.MinPriceCents, MaxPriceCents: params.MaxPriceCents,
			Sort: query.Sort, PageOffset: offset, PageSize: query.PageSize,
			SearchTerm: params.SearchTerm,
		})
		if err != nil {
			return fmt.Errorf("list store products: %w", err)
		}
		for _, row := range rows {
			page.Products = append(page.Products, ProductListing{
				Slug: row.Slug, Name: row.Name, Platform: row.Platform, Region: row.Region,
				ImageURL: row.ImageUrl, Type: row.Kind, PriceCents: availablePrice(row.PriceCents),
			})
		}
		return nil
	})
	if err != nil {
		return ProductPage{}, fmt.Errorf("read catalog page: %w", err)
	}
	return page, nil
}

func (s *Store) FacetCounts(ctx context.Context, filters Filters) (Facets, error) {
	return countFacets(ctx, s.queries, facetParams(filters))
}

// FacetCountsForSearch limits each facet to products matching the search term.
func (s *Store) FacetCountsForSearch(ctx context.Context, filters Filters, term string) (Facets, error) {
	var facets Facets
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if err := db.ConfigureTrigramSearch(ctx, tx); err != nil {
			return err
		}
		params := facetParams(filters)
		params.SearchTerm = &term
		counts, err := countFacets(ctx, s.queries.WithTx(tx), params)
		facets = counts
		return err
	})
	return facets, err
}

func facetParams(filters Filters) catalogsql.ListStoreFacetsParams {
	return catalogsql.ListStoreFacetsParams{
		Platform: selectedValues(filters.Platform), Kind: selectedValues(filters.Type),
		Region: selectedValues(filters.Region), Genre: selectedValues(filters.Genre),
		MinPriceCents: filters.MinPriceCents, MaxPriceCents: filters.MaxPriceCents,
	}
}

func selectedValues(values []string) []string {
	if len(values) == 0 {
		return nil
	}
	return values
}

func countFacets(ctx context.Context, queries *catalogsql.Queries, params catalogsql.ListStoreFacetsParams) (Facets, error) {
	rows, err := queries.ListStoreFacets(ctx, params)
	if err != nil {
		return Facets{}, fmt.Errorf("count catalog facets: %w", err)
	}
	facets := Facets{
		Platform: []FacetOption{}, Region: []FacetOption{},
		Genre: []FacetOption{}, Type: []FacetOption{},
	}
	for _, row := range rows {
		option := FacetOption{Value: row.Value, Label: row.Label, Count: row.Count}
		switch row.Dimension {
		case "platform":
			facets.Platform = append(facets.Platform, option)
		case "region":
			facets.Region = append(facets.Region, option)
		case "genre":
			facets.Genre = append(facets.Genre, option)
		case "type":
			facets.Type = append(facets.Type, option)
		case "summary":
			facets.Total = row.Count
			facets.MinPriceCents = availablePrice(row.MinPriceCents)
			facets.MaxPriceCents = availablePrice(row.MaxPriceCents)
		}
	}
	return facets, nil
}

// SQL uses -1 when no price is available. Catalog prices are nonnegative.
func availablePrice(cents int64) *int64 {
	if cents < 0 {
		return nil
	}
	return &cents
}
