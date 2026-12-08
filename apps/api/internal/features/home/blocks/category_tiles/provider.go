// Package category_tiles supplies the homepage's active category tiles.
package category_tiles

import (
	"context"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/home/internal/homesql"
)

type Tile struct {
	Slug  string
	Title string
}

type Provider struct {
	queries *homesql.Queries
}

func New(queries *homesql.Queries) *Provider {
	return &Provider{queries: queries}
}

func (p *Provider) List(ctx context.Context) ([]Tile, error) {
	rows, err := p.queries.ListActiveCategories(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active categories: %w", err)
	}
	tiles := make([]Tile, 0, len(rows))
	for _, row := range rows {
		tiles = append(tiles, Tile{Slug: row.Slug, Title: row.Title})
	}
	return tiles, nil
}
