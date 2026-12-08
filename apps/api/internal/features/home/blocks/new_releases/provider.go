// Package new_releases supplies products with a recent editorial release date.
package new_releases

import (
	"context"
	"fmt"
	"time"

	"eneba.local/monorepo/apps/api/internal/features/home/blocks/common"
	"eneba.local/monorepo/apps/api/internal/features/home/internal/homesql"
)

type Product struct {
	common.Product
	ReleasedOn time.Time
}

type Provider struct {
	queries *homesql.Queries
}

func New(queries *homesql.Queries) *Provider {
	return &Provider{queries: queries}
}

func (p *Provider) List(ctx context.Context) ([]Product, error) {
	rows, err := p.queries.ListNewReleases(ctx)
	if err != nil {
		return nil, fmt.Errorf("list new releases: %w", err)
	}
	products := make([]Product, 0, len(rows))
	for _, row := range rows {
		products = append(products, Product{
			Product: common.Product{
				Slug: row.Slug, Name: row.Name, Platform: row.Platform, Region: row.Region,
				ImageURL: row.ImageUrl, PriceCents: row.PriceCents,
			},
			ReleasedOn: row.ReleasedOn.Time,
		})
	}
	return products, nil
}
