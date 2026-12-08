// Package home owns the storefront homepage layout and block content.
package home

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"eneba.local/monorepo/apps/api/internal/features/home/blocks/bestsellers"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/category_tiles"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/common"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/deals"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/hero_banner"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/new_releases"
	"eneba.local/monorepo/apps/api/internal/features/home/internal/homesql"
)

var ErrBlockNotFound = errors.New("homepage block not found")

type Block struct {
	ID    string
	Type  string
	Title string
}

type Service struct {
	queries       *homesql.Queries
	heroBanner    *hero_banner.Provider
	deals         *deals.Provider
	bestsellers   *bestsellers.Provider
	newReleases   *new_releases.Provider
	categoryTiles *category_tiles.Provider
}

func NewService(pool *pgxpool.Pool) *Service {
	queries := homesql.New(pool)
	return &Service{
		queries:       queries,
		heroBanner:    hero_banner.New(queries),
		deals:         deals.New(queries),
		bestsellers:   bestsellers.New(queries),
		newReleases:   new_releases.New(queries),
		categoryTiles: category_tiles.New(queries),
	}
}

func (s *Service) Layout(ctx context.Context) ([]Block, error) {
	rows, err := s.queries.ListEnabledHomeBlocks(ctx)
	if err != nil {
		return nil, fmt.Errorf("list enabled homepage blocks: %w", err)
	}
	blocks := make([]Block, 0, len(rows))
	for _, row := range rows {
		blocks = append(blocks, Block{ID: row.Slug, Type: row.BlockType, Title: row.Title})
	}
	return blocks, nil
}

func (s *Service) HeroBanner(ctx context.Context) ([]hero_banner.Banner, error) {
	return listBlock(ctx, s.queries, "hero_banner", s.heroBanner.List)
}

func (s *Service) Deals(ctx context.Context) ([]common.Product, error) {
	return listBlock(ctx, s.queries, "deals", s.deals.List)
}

func (s *Service) Bestsellers(ctx context.Context) ([]common.Product, error) {
	return listBlock(ctx, s.queries, "bestsellers", s.bestsellers.List)
}

func (s *Service) NewReleases(ctx context.Context) ([]new_releases.Product, error) {
	return listBlock(ctx, s.queries, "new_releases", s.newReleases.List)
}

func (s *Service) CategoryTiles(ctx context.Context) ([]category_tiles.Tile, error) {
	return listBlock(ctx, s.queries, "category_tiles", s.categoryTiles.List)
}

func listBlock[T any](
	ctx context.Context,
	queries *homesql.Queries,
	blockType string,
	list func(context.Context) ([]T, error),
) ([]T, error) {
	_, err := queries.GetEnabledHomeBlockByType(ctx, blockType)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrBlockNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find enabled block %q: %w", blockType, err)
	}
	return list(ctx)
}
