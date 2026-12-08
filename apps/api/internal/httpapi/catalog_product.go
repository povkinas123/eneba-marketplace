package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"eneba.local/monorepo/apps/api/internal/features/catalog"
	"github.com/danielgtaylor/huma/v2"
)

type catalogProductInput struct {
	Slug string `path:"slug"`
}

type CatalogProductDetail struct {
	CatalogProduct
	Description     *string               `json:"description"`
	Gallery         []CatalogProductImage `json:"gallery" nullable:"false"`
	ActivationSteps []string              `json:"activation_steps" nullable:"false"`
	Regions         []CatalogProductTag   `json:"regions" nullable:"false"`
	Genres          []CatalogProductTag   `json:"genres" nullable:"false"`
}

type CatalogProductImage struct {
	URL string `json:"url"`
	Alt string `json:"alt"`
}

type CatalogProductTag struct {
	Code  string `json:"code"`
	Label string `json:"label"`
}

type CatalogProductOffers struct {
	Offers []CatalogProductOffer `json:"offers" nullable:"false"`
}

type CatalogProductOffer struct {
	ID         string             `json:"id" format:"uuid"`
	PriceCents int64              `json:"price_cents" minimum:"0"`
	Currency   string             `json:"currency" enum:"EUR"`
	Stock      int64              `json:"stock" minimum:"0" doc:"Number of available keys"`
	Seller     CatalogOfferSeller `json:"seller"`
}

type CatalogOfferSeller struct {
	Slug   string   `json:"slug"`
	Name   string   `json:"name"`
	Rating *float64 `json:"rating" minimum:"0" maximum:"5" doc:"Seller rating out of five, or null when unrated"`
	Sales  int64    `json:"sales" minimum:"0" doc:"Units sold by this seller in placed and fulfilled orders"`
}

type catalogProductOutput struct {
	Body CatalogProductDetail
}

type catalogProductOffersOutput struct {
	Body CatalogProductOffers
}

func registerCatalogProductRoutes(api huma.API, service catalogService) {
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
		return &catalogProductOutput{Body: catalogProductDetail(product)}, nil
	}, catalogProductOperation("getProduct", "Get an active catalog product"))

	huma.Get(api, "/v1/products/{slug}/offers", func(ctx context.Context, input *catalogProductInput) (*catalogProductOffersOutput, error) {
		if service == nil {
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		offers, err := service.GetActiveProductOffers(ctx, input.Slug)
		if errors.Is(err, catalog.ErrProductNotFound) {
			return nil, huma.Error404NotFound("Product not found")
		}
		if err != nil {
			slog.ErrorContext(ctx, "List catalog product offers", "error", err)
			return nil, huma.Error503ServiceUnavailable("Catalog data is unavailable")
		}
		result := make([]CatalogProductOffer, 0, len(offers))
		for _, offer := range offers {
			result = append(result, CatalogProductOffer{
				ID: offer.ID.String(), PriceCents: offer.PriceCents, Currency: "EUR", Stock: offer.Stock,
				Seller: CatalogOfferSeller(offer.Seller),
			})
		}
		return &catalogProductOffersOutput{Body: CatalogProductOffers{Offers: result}}, nil
	}, catalogProductOperation("listProductOffers", "List active seller offers for a product"))
}

func catalogProductOperation(id, summary string) func(*huma.Operation) {
	return func(op *huma.Operation) {
		catalogOperation(id, summary)(op)
		op.Errors = append(op.Errors, http.StatusNotFound)
	}
}

func catalogProductDetail(product catalog.Product) CatalogProductDetail {
	gallery := make([]CatalogProductImage, 0, len(product.Gallery))
	for _, image := range product.Gallery {
		gallery = append(gallery, CatalogProductImage(image))
	}
	return CatalogProductDetail{
		CatalogProduct: catalogProduct(catalog.ProductListing{
			Slug: product.Slug, Name: product.Name, Platform: product.Platform, Region: product.Region,
			Type: product.Type, ImageURL: product.ImageURL, PriceCents: product.LowestPriceCents,
		}),
		Description: product.Description, Gallery: gallery, ActivationSteps: append([]string{}, product.ActivationSteps...),
		Regions: catalogProductTags(product.Regions), Genres: catalogProductTags(product.Genres),
	}
}

func catalogProductTags(tags []catalog.ProductTag) []CatalogProductTag {
	result := make([]CatalogProductTag, 0, len(tags))
	for _, tag := range tags {
		result = append(result, CatalogProductTag(tag))
	}
	return result
}
