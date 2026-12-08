package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"

	"eneba.local/monorepo/apps/api/internal/features/home"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/category_tiles"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/common"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/hero_banner"
	"eneba.local/monorepo/apps/api/internal/features/home/blocks/new_releases"
)

type homeService interface {
	Layout(context.Context) ([]home.Block, error)
	HeroBanner(context.Context) ([]hero_banner.Banner, error)
	Deals(context.Context) ([]common.Product, error)
	Bestsellers(context.Context) ([]common.Product, error)
	NewReleases(context.Context) ([]new_releases.Product, error)
	CategoryTiles(context.Context) ([]category_tiles.Tile, error)
}

type HomeLayout struct {
	Blocks []HomeBlock `json:"blocks" nullable:"false"`
}

type HomeBlock struct {
	ID    string `json:"id"`
	Type  string `json:"type" doc:"Block type. New types may be added."`
	Title string `json:"title"`
}

type HeroBannerBlock struct {
	Banners []HomeBanner `json:"banners" nullable:"false"`
}

type HomeBanner struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	ImageURL string `json:"image_url"`
	Href     string `json:"href"`
}

type HomeProduct struct {
	Slug       string  `json:"slug"`
	Name       string  `json:"name"`
	Platform   string  `json:"platform"`
	Region     string  `json:"region"`
	ImageURL   *string `json:"image_url"`
	PriceCents int64   `json:"price_cents" minimum:"0"`
	Currency   string  `json:"currency" enum:"EUR"`
}

type DealsBlock struct {
	Products []DealProduct `json:"products" nullable:"false"`
}

type DealProduct struct {
	HomeProduct
	MSRPCents *int64 `json:"msrp_cents" minimum:"0"`
}

type BestsellersBlock struct {
	Products []HomeProduct `json:"products" nullable:"false"`
}

type NewReleasesBlock struct {
	Products []NewReleaseProduct `json:"products" nullable:"false"`
}

type NewReleaseProduct struct {
	HomeProduct
	ReleasedOn string `json:"released_on" format:"date"`
}

type CategoryTilesBlock struct {
	Tiles []CategoryTile `json:"tiles" nullable:"false"`
}

type CategoryTile struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

type homeOutput[T any] struct {
	Body T
}

func registerHome(api huma.API, service homeService) {
	const blockPath = "/v1/home/blocks/"
	layoutErrors := []int{http.StatusServiceUnavailable}
	blockErrors := []int{http.StatusNotFound, http.StatusServiceUnavailable}
	registerHomeGet(api, service, "/v1/home", "homeLayout", "Get homepage layout", layoutErrors, getHomeLayout)
	registerHomeGet(api, service, blockPath+"hero_banner", "homeHeroBanner", "Get homepage banners", blockErrors, getHeroBanner)
	registerHomeGet(api, service, blockPath+"deals", "homeDeals", "Get homepage deals", blockErrors, getDeals)
	registerHomeGet(api, service, blockPath+"bestsellers", "homeBestsellers", "Get homepage bestsellers", blockErrors, getBestsellers)
	registerHomeGet(api, service, blockPath+"new_releases", "homeNewReleases", "Get homepage new releases", blockErrors, getNewReleases)
	registerHomeGet(api, service, blockPath+"category_tiles", "homeCategoryTiles", "Get homepage category tiles", blockErrors, getCategoryTiles)
}

func registerHomeGet[T any](
	api huma.API,
	service homeService,
	path, operationID, summary string,
	statuses []int,
	load func(context.Context, homeService) (T, error),
) {
	huma.Get(api, path, func(ctx context.Context, _ *struct{}) (*homeOutput[T], error) {
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Homepage data is unavailable")
		}
		body, err := load(ctx, service)
		if errors.Is(err, home.ErrBlockNotFound) {
			return nil, huma.Error404NotFound("Homepage block is unavailable")
		}
		if err != nil {
			slog.ErrorContext(ctx, "Load homepage data", "operation", operationID, "error", err)
			return nil, huma.Error503ServiceUnavailable("Homepage data is unavailable")
		}
		return &homeOutput[T]{Body: body}, nil
	}, func(operation *huma.Operation) {
		operation.OperationID = operationID
		operation.Summary = summary
		operation.Errors = statuses
	})
}

func getHomeLayout(ctx context.Context, service homeService) (HomeLayout, error) {
	blocks, err := service.Layout(ctx)
	return HomeLayout{Blocks: mapItems(blocks, func(block home.Block) HomeBlock {
		return HomeBlock{ID: block.ID, Type: block.Type, Title: block.Title}
	})}, err
}

func getHeroBanner(ctx context.Context, service homeService) (HeroBannerBlock, error) {
	banners, err := service.HeroBanner(ctx)
	return HeroBannerBlock{Banners: mapItems(banners, func(banner hero_banner.Banner) HomeBanner {
		return HomeBanner{ID: banner.Slug, Title: banner.Title, ImageURL: banner.ImageURL, Href: banner.Href}
	})}, err
}

func getDeals(ctx context.Context, service homeService) (DealsBlock, error) {
	products, err := service.Deals(ctx)
	return DealsBlock{Products: mapItems(products, func(product common.Product) DealProduct {
		return DealProduct{HomeProduct: homeProduct(product), MSRPCents: product.ReferencePriceCents}
	})}, err
}

func getBestsellers(ctx context.Context, service homeService) (BestsellersBlock, error) {
	products, err := service.Bestsellers(ctx)
	return BestsellersBlock{Products: mapItems(products, homeProduct)}, err
}

func getNewReleases(ctx context.Context, service homeService) (NewReleasesBlock, error) {
	products, err := service.NewReleases(ctx)
	return NewReleasesBlock{Products: mapItems(products, func(product new_releases.Product) NewReleaseProduct {
		return NewReleaseProduct{HomeProduct: homeProduct(product.Product), ReleasedOn: product.ReleasedOn.Format(time.DateOnly)}
	})}, err
}

func getCategoryTiles(ctx context.Context, service homeService) (CategoryTilesBlock, error) {
	tiles, err := service.CategoryTiles(ctx)
	return CategoryTilesBlock{Tiles: mapItems(tiles, func(tile category_tiles.Tile) CategoryTile {
		return CategoryTile{ID: tile.Slug, Title: tile.Title}
	})}, err
}

func homeProduct(product common.Product) HomeProduct {
	return HomeProduct{
		Slug: product.Slug, Name: product.Name, Platform: product.Platform, Region: product.Region,
		ImageURL: product.ImageURL, PriceCents: product.PriceCents, Currency: "EUR",
	}
}

func mapItems[T, U any](items []T, convert func(T) U) []U {
	result := make([]U, 0, len(items))
	for _, item := range items {
		result = append(result, convert(item))
	}
	return result
}
