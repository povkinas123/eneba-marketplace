// Package hero_banner supplies the homepage's active promotional banners.
package hero_banner

import (
	"context"
	"fmt"

	"eneba.local/monorepo/apps/api/internal/features/home/internal/homesql"
)

type Banner struct {
	Slug     string
	Title    string
	ImageURL string
	Href     string
}

type Provider struct {
	queries *homesql.Queries
}

func New(queries *homesql.Queries) *Provider {
	return &Provider{queries: queries}
}

func (p *Provider) List(ctx context.Context) ([]Banner, error) {
	rows, err := p.queries.ListActiveBanners(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active banners: %w", err)
	}
	banners := make([]Banner, 0, len(rows))
	for _, row := range rows {
		banners = append(banners, Banner{
			Slug: row.Slug, Title: row.Title, ImageURL: row.ImageUrl, Href: row.Href,
		})
	}
	return banners, nil
}
