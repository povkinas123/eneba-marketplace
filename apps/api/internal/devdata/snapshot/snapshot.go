package snapshot

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

const (
	Version      = 1
	Currency     = "EUR"
	Synthetic    = "synthetic"
	Eneba        = "eneba"
	ExtraSellerA = "demo-extra-a"
	ExtraSellerB = "demo-extra-b"
)

type Snapshot struct {
	Version    int         `json:"version"`
	Source     string      `json:"source"`
	CapturedAt *time.Time  `json:"captured_at"`
	Currency   string      `json:"currency"`
	Products   []Product   `json:"products"`
	Sellers    []Seller    `json:"sellers"`
	Offers     []Offer     `json:"offers"`
	HomeBlocks []HomeBlock `json:"home_blocks"`
	Banners    []Banner    `json:"banners"`
}

type Product struct {
	Slug            string         `json:"slug"`
	Name            string         `json:"name"`
	Kind            string         `json:"kind"`
	Platform        string         `json:"platform"`
	Regions         []Region       `json:"regions"`
	Genres          []Genre        `json:"genres,omitempty"`
	ImageURL        *string        `json:"image_url"`
	SourceURL       *string        `json:"source_url"`
	Description     *string        `json:"description,omitempty"`
	Gallery         []ProductImage `json:"gallery,omitempty"`
	ActivationSteps []string       `json:"activation_steps,omitempty"`
}

type ProductImage struct {
	URL string `json:"url"`
	Alt string `json:"alt"`
}

type Region struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type Genre struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type Seller struct {
	Slug             string `json:"slug"`
	Name             string `json:"name"`
	RatingHundredths *int   `json:"rating_hundredths,omitempty"`
}

type Offer struct {
	ProductSlug                string `json:"product_slug"`
	SellerSlug                 string `json:"seller_slug"`
	PriceCents                 int64  `json:"price_cents"`
	MSRPCents                  *int64 `json:"msrp_cents"`
	PromotionalPriceCents      *int64 `json:"promotional_price_cents"`
	MSRPDiscountPercent        *int   `json:"msrp_discount_percent"`
	PromotionalDiscountPercent *int   `json:"promotional_discount_percent"`
}

func (offer Offer) EffectivePriceCents() int64 {
	if offer.PromotionalPriceCents != nil {
		return min(offer.PriceCents, *offer.PromotionalPriceCents)
	}
	return offer.PriceCents
}

type HomeBlock struct {
	Slug         string   `json:"slug"`
	Title        string   `json:"title"`
	ProductSlugs []string `json:"product_slugs"`
}

type Banner struct {
	Slug     string `json:"slug"`
	Title    string `json:"title"`
	ImageURL string `json:"image_url"`
	Href     string `json:"href"`
}

func Read(path string) (Snapshot, error) {
	file, err := os.Open(path)
	if err != nil {
		return Snapshot{}, err
	}
	defer func() { _ = file.Close() }()

	var value Snapshot
	decoder := json.NewDecoder(file)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&value); err != nil {
		return Snapshot{}, fmt.Errorf("decode snapshot: %w", err)
	}
	var extra json.RawMessage
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return Snapshot{}, errors.New("snapshot must contain a single JSON value")
	}
	if err := value.Validate(); err != nil {
		return Snapshot{}, err
	}
	return value, nil
}

func Write(path string, value Snapshot) error {
	if err := value.Validate(); err != nil {
		return err
	}
	value.Products = slices.Clone(value.Products)
	value.Sellers = slices.Clone(value.Sellers)
	value.Offers = slices.Clone(value.Offers)
	slices.SortFunc(value.Products, func(a, b Product) int { return strings.Compare(a.Slug, b.Slug) })
	slices.SortFunc(value.Sellers, func(a, b Seller) int { return strings.Compare(a.Slug, b.Slug) })
	slices.SortFunc(value.Offers, func(a, b Offer) int {
		if order := strings.Compare(a.ProductSlug, b.ProductSlug); order != 0 {
			return order
		}
		return strings.Compare(a.SellerSlug, b.SellerSlug)
	})
	for i := range value.Products {
		regions := slices.Clone(value.Products[i].Regions)
		slices.SortFunc(regions, func(a, b Region) int { return strings.Compare(a.Code, b.Code) })
		value.Products[i].Regions = regions
		genres := slices.Clone(value.Products[i].Genres)
		slices.SortFunc(genres, func(a, b Genre) int { return strings.Compare(a.Code, b.Code) })
		value.Products[i].Genres = genres
	}

	return WriteJSON(path, value)
}

// WriteJSON replaces a development-data file only after the new file is complete.
func WriteJSON(path string, value any) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	file, err := os.CreateTemp(dir, ".snapshot-*.tmp")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(file.Name()) }()
	defer func() { _ = file.Close() }()

	encoder := json.NewEncoder(file)
	encoder.SetEscapeHTML(false)
	encoder.SetIndent("", "  ")
	if err := encoder.Encode(value); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), path)
}

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

func IsSlug(value string) bool { return slugPattern.MatchString(value) }

func (value Snapshot) Validate() error {
	if value.Version != Version || value.Currency != Currency {
		return fmt.Errorf("snapshot must use version %d and %s", Version, Currency)
	}
	switch value.Source {
	case Synthetic:
		if value.CapturedAt != nil {
			return errors.New("synthetic snapshot must use a null capture time")
		}
	case Eneba:
		if value.CapturedAt == nil || value.CapturedAt.IsZero() {
			return errors.New("snapshot from Eneba requires a capture time")
		}
	default:
		return fmt.Errorf("unsupported snapshot source %q", value.Source)
	}
	if len(value.Products) == 0 {
		return errors.New("snapshot contains no products")
	}

	products := make(map[string]bool, len(value.Products))
	for _, product := range value.Products {
		if err := validateProduct(product, value.Source); err != nil {
			return err
		}
		if err := insertSlug(products, product.Slug, "product"); err != nil {
			return err
		}
	}
	sellers := make(map[string]bool, len(value.Sellers))
	for _, seller := range value.Sellers {
		if strings.TrimSpace(seller.Name) == "" || seller.Slug == ExtraSellerA || seller.Slug == ExtraSellerB ||
			!inRange(seller.RatingHundredths, 0, 500) {
			return fmt.Errorf("invalid seller %q", seller.Slug)
		}
		if err := insertSlug(sellers, seller.Slug, "seller"); err != nil {
			return err
		}
	}
	if err := validateOffers(value.Offers, products, sellers); err != nil {
		return err
	}
	return value.validateHome(products)
}

func validateProduct(product Product, source string) error {
	if strings.TrimSpace(product.Name) == "" || strings.TrimSpace(product.Platform) == "" ||
		(product.Kind != "game" && product.Kind != "gift_card") || len(product.Regions) == 0 {
		return fmt.Errorf("incomplete product %q", product.Slug)
	}
	codes := make(map[string]bool, len(product.Regions))
	for _, region := range product.Regions {
		if strings.TrimSpace(region.Name) == "" || !IsSlug(region.Code) || codes[region.Code] {
			return fmt.Errorf("invalid or duplicate region for product %q", product.Slug)
		}
		codes[region.Code] = true
	}
	clear(codes)
	for _, genre := range product.Genres {
		if strings.TrimSpace(genre.Name) == "" || !IsSlug(genre.Code) || codes[genre.Code] {
			return fmt.Errorf("invalid or duplicate genre for product %q", product.Slug)
		}
		codes[genre.Code] = true
	}
	if product.ImageURL != nil && !validWebPath(*product.ImageURL) {
		return fmt.Errorf("invalid image URL for product %q", product.Slug)
	}
	if product.Description != nil && strings.TrimSpace(*product.Description) == "" {
		return fmt.Errorf("empty description for product %q", product.Slug)
	}
	images := make(map[string]bool, len(product.Gallery))
	for _, image := range product.Gallery {
		if !validWebPath(image.URL) || images[image.URL] {
			return fmt.Errorf("invalid or duplicate gallery image for product %q", product.Slug)
		}
		images[image.URL] = true
	}
	for _, step := range product.ActivationSteps {
		if strings.TrimSpace(step) == "" {
			return fmt.Errorf("empty activation step for product %q", product.Slug)
		}
	}
	if source == Eneba && (product.SourceURL == nil || *product.SourceURL != "https://www.eneba.com/"+product.Slug) {
		return fmt.Errorf("invalid Eneba source URL for product %q", product.Slug)
	}
	return nil
}

func validateOffers(offers []Offer, products, sellers map[string]bool) error {
	type offerKey struct{ product, seller string }
	pairs := make(map[offerKey]bool, len(offers))
	hasOffer := make(map[string]bool, len(products))
	// Leave room for the highest synthetic offer markup during seeding.
	const maxPrice = int64(1<<63 - 1 - 200)
	for _, offer := range offers {
		key := offerKey{offer.ProductSlug, offer.SellerSlug}
		if !products[key.product] || !sellers[key.seller] || pairs[key] {
			return fmt.Errorf("unknown or duplicate offer for %q and %q", key.product, key.seller)
		}
		if offer.PriceCents < 0 || offer.PriceCents > maxPrice ||
			!inRange(offer.MSRPCents, 0, maxPrice) || !inRange(offer.PromotionalPriceCents, 0, maxPrice) ||
			!inRange(offer.MSRPDiscountPercent, 0, 100) || !inRange(offer.PromotionalDiscountPercent, 0, 100) {
			return fmt.Errorf("invalid price or discount for %q and %q", key.product, key.seller)
		}
		pairs[key] = true
		hasOffer[key.product] = true
	}
	for slug := range products {
		if !hasOffer[slug] {
			return fmt.Errorf("product %q has no offer", slug)
		}
	}
	return nil
}

func (value Snapshot) validateHome(products map[string]bool) error {
	blocks := make(map[string]bool, len(value.HomeBlocks))
	for _, block := range value.HomeBlocks {
		if strings.TrimSpace(block.Title) == "" {
			return fmt.Errorf("missing title for home block %q", block.Slug)
		}
		if err := insertSlug(blocks, block.Slug, "home block"); err != nil {
			return err
		}
		placements := make(map[string]bool, len(block.ProductSlugs))
		for _, slug := range block.ProductSlugs {
			if !products[slug] || placements[slug] {
				return fmt.Errorf("unknown or duplicate product %q in home block %q", slug, block.Slug)
			}
			placements[slug] = true
		}
	}
	banners := make(map[string]bool, len(value.Banners))
	for _, banner := range value.Banners {
		if strings.TrimSpace(banner.Title) == "" || !validWebPath(banner.ImageURL) || !validWebPath(banner.Href) {
			return fmt.Errorf("invalid banner %q", banner.Slug)
		}
		if err := insertSlug(banners, banner.Slug, "banner"); err != nil {
			return err
		}
	}
	return nil
}

func insertSlug(entries map[string]bool, slug, kind string) error {
	if !IsSlug(slug) || entries[slug] {
		return fmt.Errorf("invalid or duplicate %s slug %q", kind, slug)
	}
	entries[slug] = true
	return nil
}

func inRange[T int | int64](value *T, low, high T) bool {
	return value == nil || *value >= low && *value <= high
}

func validWebPath(value string) bool {
	parsed, err := url.Parse(value)
	if err != nil || parsed.User != nil || strings.Contains(parsed.Path, "\\") {
		return false
	}
	if parsed.Scheme == "https" {
		return parsed.Hostname() != ""
	}
	return parsed.Scheme == "" && parsed.Host == "" &&
		strings.HasPrefix(parsed.Path, "/") && !strings.HasPrefix(parsed.Path, "//")
}
