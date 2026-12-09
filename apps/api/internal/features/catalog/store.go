package catalog

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"eneba.local/monorepo/apps/api/internal/features/catalog/internal/catalogsql"
	"eneba.local/monorepo/apps/api/internal/shared/productcopy"
)

var ErrProductNotFound = errors.New("catalog product not found")

type Product struct {
	ID               uuid.UUID
	Slug             string
	Name             string
	Platform         string
	Region           string
	ImageURL         *string
	Type             *string
	LowestPriceCents *int64
	Description      *string
	ActivationSteps  []string
	Gallery          []ProductImage
	Regions          []ProductTag
	Genres           []ProductTag
}

type ProductImage struct {
	URL string
	Alt string
}

type ProductTag struct {
	Code  string
	Label string
}

type ProductOffer struct {
	ID         uuid.UUID
	PriceCents int64
	Stock      int64
	Seller     OfferSeller
}

type OfferSeller struct {
	Slug   string
	Name   string
	Rating *float64
	Sales  int64
}

type Store struct {
	queries *catalogsql.Queries
	pool    *pgxpool.Pool
}

func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{queries: catalogsql.New(pool), pool: pool}
}

func (s *Store) GetActiveProductBySlug(ctx context.Context, slug string) (Product, error) {
	var product Product
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	err := pgx.BeginTxFunc(ctx, s.pool, options, func(tx pgx.Tx) error {
		var err error
		product, err = readProduct(ctx, s.queries.WithTx(tx), slug)
		return err
	})
	if err != nil {
		return Product{}, err
	}
	return product, nil
}

func readProduct(ctx context.Context, queries *catalogsql.Queries, slug string) (Product, error) {
	row, err := queries.GetActiveProductBySlug(ctx, slug)
	if errors.Is(err, pgx.ErrNoRows) {
		return Product{}, ErrProductNotFound
	}
	if err != nil {
		return Product{}, fmt.Errorf("read product: %w", err)
	}
	product := Product{
		ID:               row.ID,
		Slug:             row.Slug,
		Name:             row.Name,
		Platform:         row.Platform,
		Region:           row.Region,
		ImageURL:         row.ImageUrl,
		Type:             row.Kind,
		LowestPriceCents: availablePrice(row.PriceCents),
		Description:      row.Description,
		ActivationSteps:  row.ActivationSteps,
	}
	fillMissingProductCopy(&product)
	images, err := queries.ListProductImages(ctx, row.ID)
	if err != nil {
		return Product{}, fmt.Errorf("list product images: %w", err)
	}
	for _, image := range images {
		product.Gallery = append(product.Gallery, ProductImage{URL: image.Url, Alt: image.Alt})
	}
	if len(product.Gallery) == 0 && product.ImageURL != nil {
		product.Gallery = []ProductImage{{URL: *product.ImageURL, Alt: product.Name}}
	}
	regions, err := queries.ListProductRegions(ctx, row.ID)
	if err != nil {
		return Product{}, fmt.Errorf("list product regions: %w", err)
	}
	for _, region := range regions {
		product.Regions = append(product.Regions, ProductTag(region))
	}
	genres, err := queries.ListProductGenres(ctx, row.ID)
	if err != nil {
		return Product{}, fmt.Errorf("list product genres: %w", err)
	}
	for _, genre := range genres {
		product.Genres = append(product.Genres, ProductTag(genre))
	}
	return product, nil
}

func fillMissingProductCopy(product *Product) {
	missingDescription := product.Description == nil || strings.TrimSpace(*product.Description) == ""
	missingActivation := !slices.ContainsFunc(product.ActivationSteps, func(step string) bool {
		return strings.TrimSpace(step) != ""
	})
	if !missingDescription && !missingActivation {
		return
	}

	var kind string
	if product.Type != nil {
		kind = *product.Type
	}
	description, steps := productcopy.ForProduct(product.Slug, product.Name, product.Platform, kind, product.Region)
	if missingDescription && description != "" {
		product.Description = &description
	}
	if missingActivation && len(steps) > 0 {
		product.ActivationSteps = steps
	}
}

func (s *Store) GetActiveProductOffers(ctx context.Context, slug string) ([]ProductOffer, error) {
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	var offers []ProductOffer
	err := pgx.BeginTxFunc(ctx, s.pool, options, func(tx pgx.Tx) error {
		queries := s.queries.WithTx(tx)
		id, err := queries.GetActiveProductIDBySlug(ctx, slug)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrProductNotFound
		}
		if err != nil {
			return fmt.Errorf("locate product for offer list: %w", err)
		}
		rows, err := queries.ListActiveProductOffers(ctx, id)
		if err != nil {
			return fmt.Errorf("list product offers: %w", err)
		}
		offers = make([]ProductOffer, 0, len(rows))
		for _, row := range rows {
			seller := OfferSeller{Slug: row.SellerSlug, Name: row.SellerName, Sales: row.Sales}
			if row.RatingHundredths != nil {
				rating := float64(*row.RatingHundredths) / 100
				seller.Rating = &rating
			}
			offers = append(offers, ProductOffer{
				ID: row.ID, PriceCents: row.PriceCents, Stock: row.Stock, Seller: seller,
			})
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return offers, nil
}
