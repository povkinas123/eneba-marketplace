// Package deals supplies in-stock products with a price below their MSRP.
package deals

import (
	"context"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/home/blocks/common"
	"eneba.local/monorepo/apps/api/internal/features/home/internal/homesql"
)

type Provider struct {
	queries *homesql.Queries
}

func New(queries *homesql.Queries) *Provider {
	return &Provider{queries: queries}
}

func (p *Provider) List(ctx context.Context) ([]common.Product, error) {
	rows, err := p.queries.ListDeals(ctx)
	if err != nil {
		return nil, fmt.Errorf("list deals: %w", err)
	}
	products := make([]common.Product, 0, len(rows))
	for _, row := range rows {
		products = append(products, common.Product{
			Slug: row.Slug, Name: row.Name, Platform: row.Platform, Region: row.Region,
			ImageURL: row.ImageUrl, PriceCents: row.PriceCents, ReferencePriceCents: row.MsrpCents,
		})
	}
	return products, nil
}
