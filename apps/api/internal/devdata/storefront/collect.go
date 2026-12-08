package storefront

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
)

const origin = "https://www.eneba.com"

type limits struct {
	products, listings, details int
}

func WriteSnapshot(ctx context.Context, destination, cacheDir string) error {
	base, err := url.Parse(origin)
	if err != nil {
		return err
	}
	budget := limits{products: snapshot.ProductsPerCategory, listings: 10, details: 25}
	return capture(ctx, base, destination, cacheDir, requestInterval, budget)
}

func capture(ctx context.Context, base *url.URL, destination, cacheDir string, interval time.Duration, budget limits) error {
	cache, err := openCache(cacheDir)
	if err != nil {
		return err
	}
	defer cache.close()
	transport := http.DefaultTransport.(*http.Transport).Clone()
	// Avoid implicit retries on reused connections outside the pacing loop.
	transport.DisableKeepAlives = true
	client := &fetcher{
		origin: base, cache: cache, interval: interval,
		http: &http.Client{
			Timeout:       20 * time.Second,
			Transport:     transport,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
	if err := client.loadRobots(ctx); err != nil {
		return err
	}
	value, err := collect(ctx, client, budget)
	if err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return snapshot.Write(destination, value)
}

type collector struct {
	fetch        *fetcher
	budget       limits
	details      int
	shortIDs     map[string]bool
	productSlugs map[string]bool
	sellers      map[string]snapshot.Seller
	snapshot     snapshot.Snapshot
}

func collect(ctx context.Context, fetch *fetcher, budget limits) (snapshot.Snapshot, error) {
	collector := collector{
		fetch: fetch, budget: budget, shortIDs: make(map[string]bool), productSlugs: make(map[string]bool),
		sellers: make(map[string]snapshot.Seller),
		snapshot: snapshot.Snapshot{
			Version: snapshot.Version, Source: snapshot.Eneba, Currency: snapshot.Currency,
			CapturedAt: &fetch.cache.run.StartedAt, Banners: snapshot.DemoBanners(),
		},
	}
	categories := snapshot.Categories()
	for i, category := range categories {
		err := collector.category(ctx, category, len(categories)-i-1)
		if err != nil {
			return snapshot.Snapshot{}, fmt.Errorf("collect %s: %w", category.Slug, err)
		}
	}
	for _, seller := range collector.sellers {
		collector.snapshot.Sellers = append(collector.snapshot.Sellers, seller)
	}
	return collector.snapshot, nil
}

func (c *collector) category(ctx context.Context, category snapshot.Category, remaining int) error {
	visited := make(map[string]bool)
	block := snapshot.HomeBlock{Slug: "demo-" + category.Slug, Title: category.Title}
	sampled := false
	found := 0
	route := category.Listing
	for listing := 0; listing < c.budget.listings && route != ""; listing++ {
		if visited[route] {
			return fmt.Errorf("listing pagination loop at %s", route)
		}
		visited[route] = true
		page, err := c.fetch.getPage(ctx, route, true)
		if err != nil {
			return err
		}

		for _, candidate := range page.Products {
			if !mayBelong(candidate.Product, category) ||
				c.shortIDs[candidate.ShortID] || c.productSlugs[candidate.Product.Slug] {
				continue
			}
			if !sampled || (needsDetail(candidate) && c.details < c.budget.details-remaining) {
				if err := c.enrich(ctx, &candidate); err != nil {
					return err
				}
				sampled = true
			}
			if !mayBelong(candidate.Product, category) || candidate.Product.Platform == "" ||
				len(candidate.Product.Regions) == 0 || !c.add(candidate) {
				continue
			}
			if len(block.ProductSlugs) < 8 {
				block.ProductSlugs = append(block.ProductSlugs, candidate.Product.Slug)
			}
			found++
			if found == c.budget.products {
				c.snapshot.HomeBlocks = append(c.snapshot.HomeBlocks, block)
				return nil
			}
		}
		route, err = c.fetch.nextListing(route, page.Next, category.Listing)
		if err != nil {
			return err
		}
	}
	return fmt.Errorf("found %d of %d eligible products", found, c.budget.products)
}

func mayBelong(product snapshot.Product, category snapshot.Category) bool {
	if category.Platform == "" {
		return product.Kind == "gift_card"
	}
	return product.Kind == "game" && (product.Platform == "" || product.Platform == category.Platform)
}

func needsDetail(candidate candidate) bool {
	product := candidate.Product
	return product.Platform == "" || len(product.Regions) == 0 || product.ImageURL == nil || len(candidate.Offers) == 0
}

func (c *collector) enrich(ctx context.Context, record *candidate) error {
	if c.details >= c.budget.details {
		return fmt.Errorf("product detail request budget exhausted")
	}
	c.details++
	route := "/" + record.Product.Slug
	page, err := c.fetch.getPage(ctx, route, false)
	if err != nil {
		return err
	}
	if len(page.Products) != 1 || page.Products[0].ShortID != record.ShortID || page.Products[0].Product.Slug != record.Product.Slug {
		return fmt.Errorf("product detail identity does not match %s", route)
	}
	detail := page.Products[0]
	if record.Product.Platform == "" {
		record.Product.Platform = detail.Product.Platform
	}
	if len(record.Product.Regions) == 0 {
		record.Product.Regions = detail.Product.Regions
	}
	if record.Product.ImageURL == nil {
		record.Product.ImageURL = detail.Product.ImageURL
	}
	record.Offers = append(record.Offers, detail.Offers...)
	return nil
}

func (c *collector) add(record candidate) bool {
	offers := make(map[string]snapshot.Offer)
	for _, observed := range record.Offers {
		slug := observed.Seller.Slug
		if slug == snapshot.ExtraSellerA || slug == snapshot.ExtraSellerB {
			continue
		}
		previous, found := offers[slug]
		if !found || observed.Offer.EffectivePriceCents() < previous.EffectivePriceCents() {
			offers[slug] = observed.Offer
			c.sellers[slug] = observed.Seller
		}
	}
	if len(offers) == 0 {
		return false
	}
	for _, offer := range offers {
		c.snapshot.Offers = append(c.snapshot.Offers, offer)
	}
	source := origin + "/" + record.Product.Slug
	record.Product.SourceURL = &source
	c.snapshot.Products = append(c.snapshot.Products, record.Product)
	c.shortIDs[record.ShortID] = true
	c.productSlugs[record.Product.Slug] = true
	return true
}

func (f *fetcher) getPage(ctx context.Context, route string, listing bool) (page, error) {
	target, err := f.origin.Parse(route)
	if err != nil || !f.scopedURL(target) {
		return page{}, fmt.Errorf("invalid storefront page %q", route)
	}
	if !listing && (!snapshot.IsSlug(strings.TrimPrefix(target.Path, "/")) || target.RawQuery != "") {
		return page{}, fmt.Errorf("invalid storefront product URL %q", route)
	}
	if err := f.allowed(target); err != nil {
		return page{}, err
	}
	cachePath := f.cache.pagePath(target.String())
	if saved, err := os.ReadFile(cachePath); err == nil {
		var parsed page
		if err := json.Unmarshal(saved, &parsed); err == nil && parsed.Products != nil {
			return parsed, nil
		}
	} else if !os.IsNotExist(err) {
		return page{}, err
	}

	body, err := f.fetch(ctx, route, maxResponseBytes)
	if err != nil {
		return page{}, err
	}
	parsed, err := parsePage(bytes.NewReader(body), listing)
	if err != nil {
		return page{}, fmt.Errorf("parse %s: %w", route, err)
	}
	if err := snapshot.WriteJSON(cachePath, parsed); err != nil {
		return page{}, fmt.Errorf("cache %s: %w", route, err)
	}
	return parsed, nil
}

func (f *fetcher) nextListing(current, href, allowedPath string) (string, error) {
	if href == "" {
		return "", nil
	}
	from, err := f.origin.Parse(current)
	if err != nil {
		return "", err
	}
	next, err := from.Parse(href)
	if err != nil || !f.scopedURL(next) || strings.TrimSuffix(next.Path, "/") != allowedPath {
		return "", fmt.Errorf("next link left storefront category %s", allowedPath)
	}
	query, err := url.ParseQuery(next.RawQuery)
	values := query["page"]
	if err != nil || len(query) != 1 || len(values) != 1 {
		return "", fmt.Errorf("unexpected pagination parameters for %s", allowedPath)
	}
	number, err := strconv.Atoi(values[0])
	if err != nil || number < 1 {
		return "", fmt.Errorf("invalid pagination number for %s", allowedPath)
	}
	return allowedPath + "?page=" + strconv.Itoa(number), nil
}
