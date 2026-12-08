package storefront

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/url"
	"slices"
	"strings"

	"eneba.local/monorepo/apps/api/internal/devdata/snapshot"
	"golang.org/x/net/html"
)

type page struct {
	Next     string
	Products []candidate
}

type candidate struct {
	ShortID string
	Product snapshot.Product
	Offers  []observedOffer
}

type observedOffer struct {
	ID     string
	Seller snapshot.Seller
	Offer  snapshot.Offer
}

type entity map[string]json.RawMessage
type apolloState map[string]entity

type connection struct {
	Edges []struct {
		Node json.RawMessage
	}
}

type queryArguments struct {
	Context struct {
		Country  string
		Language string
		Region   string
	}
	Price struct{ Currency string }
}

func parsePage(reader io.Reader, listing bool) (page, error) {
	state, next, err := readPageHTML(reader)
	if err != nil {
		return page{}, err
	}
	root := state["ROOT_QUERY"]
	if root == nil {
		return page{}, errors.New("missing ROOT_QUERY in Apollo state")
	}

	field := "product"
	if listing {
		field = "search"
	}
	var products []candidate
	matched := false
	for _, key := range root.keys(field) {
		var args queryArguments
		if err := arguments(key, &args); err != nil || args.Context.Country != "LT" ||
			args.Context.Language != "en" || args.Context.Region != "lithuania" {
			continue
		}
		if args.Price.Currency != "" && args.Price.Currency != "EUR" {
			continue
		}
		value := state.resolve(root[key])
		if listing && (args.Price.Currency != "EUR" || value["results"] == nil) {
			continue
		}
		if matched {
			return page{}, fmt.Errorf("multiple %s records for the requested context in Apollo state", field)
		}
		matched = true
		if listing {
			products, err = parseListing(state, value)
			if err != nil {
				return page{}, err
			}
			continue
		}
		product, ok := parseProduct(state, value)
		if !ok {
			return page{}, errors.New("required fields are missing from the Apollo product record")
		}
		products = []candidate{product}
	}
	if !matched {
		return page{}, fmt.Errorf("no %s data for LT, en, Lithuania in EUR in Apollo state", field)
	}
	return page{Next: next, Products: products}, nil
}

func readPageHTML(reader io.Reader) (apolloState, string, error) {
	tokenizer := html.NewTokenizer(reader)
	var state apolloState
	next := ""
	for {
		switch tokenizer.Next() {
		case html.ErrorToken:
			err := tokenizer.Err()
			if !errors.Is(err, io.EOF) {
				return nil, "", fmt.Errorf("read storefront HTML: %w", err)
			}
			if state == nil {
				return nil, "", errors.New("storefront HTML is missing __APOLLO_STATE__")
			}
			return state, next, nil
		case html.StartTagToken, html.SelfClosingTagToken:
			token := tokenizer.Token()
			switch token.Data {
			case "script":
				if attribute(token, "id") != "__APOLLO_STATE__" {
					continue
				}
				if state != nil {
					return nil, "", errors.New("storefront HTML contains duplicate __APOLLO_STATE__ scripts")
				}
				if tokenizer.Next() != html.TextToken {
					return nil, "", errors.New("storefront HTML contains an empty __APOLLO_STATE__ script")
				}
				if err := json.Unmarshal(tokenizer.Text(), &state); err != nil {
					return nil, "", fmt.Errorf("decode __APOLLO_STATE__: %w", err)
				}
				if state == nil {
					return nil, "", errors.New("storefront HTML contains an empty Apollo state")
				}
				if tokenizer.Next() != html.EndTagToken || tokenizer.Token().Data != "script" {
					return nil, "", errors.New("storefront HTML contains an unclosed __APOLLO_STATE__ script")
				}
			case "link", "a":
				if next == "" && slices.Contains(strings.Fields(strings.ToLower(attribute(token, "rel"))), "next") {
					next = attribute(token, "href")
				}
			}
		}
	}
}

func attribute(token html.Token, key string) string {
	for _, attr := range token.Attr {
		if attr.Key == key {
			return attr.Val
		}
	}
	return ""
}

func (record entity) keys(field string) []string {
	var keys []string
	for key := range record {
		if key == field || strings.HasPrefix(key, field+"(") {
			keys = append(keys, key)
		}
	}
	slices.Sort(keys)
	return keys
}

func arguments(key string, target any) error {
	_, raw, found := strings.Cut(key, "(")
	if !found || !strings.HasSuffix(raw, ")") {
		return errors.New("missing GraphQL field arguments")
	}
	return json.Unmarshal([]byte(strings.TrimSuffix(raw, ")")), target)
}

func (record entity) string(field string) string {
	var value string
	if err := json.Unmarshal(record[field], &value); err != nil {
		return ""
	}
	return strings.TrimSpace(value)
}

func (state apolloState) resolve(value json.RawMessage) entity {
	var record entity
	if err := json.Unmarshal(value, &record); err != nil {
		return nil
	}
	if ref := record.string("__ref"); ref != "" {
		return state[ref]
	}
	return record
}

func (state apolloState) resolveList(value json.RawMessage) []entity {
	var values []json.RawMessage
	if err := json.Unmarshal(value, &values); err != nil {
		return nil
	}
	records := make([]entity, 0, len(values))
	for _, raw := range values {
		records = append(records, state.resolve(raw))
	}
	return records
}

func parseListing(state apolloState, value entity) ([]candidate, error) {
	var results connection
	if err := json.Unmarshal(value["results"], &results); err != nil || results.Edges == nil {
		return nil, errors.New("missing valid edges in Apollo search results")
	}
	products := make([]candidate, 0, len(results.Edges))
	for _, edge := range results.Edges {
		if product, ok := parseProduct(state, state.resolve(edge.Node)); ok {
			products = append(products, product)
		}
	}
	if len(results.Edges) > 0 && len(products) == 0 {
		return nil, errors.New("no valid product data in Apollo search results")
	}
	return products, nil
}

func parseProduct(state apolloState, value entity) (candidate, bool) {
	drm := state.resolve(value["drm"])
	sourceType := state.resolve(value["type"]).string("value")
	kind, platform := normalizeProductType(sourceType, drm.string("slug"), drm.string("name"))
	product := snapshot.Product{
		Slug:     value.string("slug"),
		Name:     value.string("name"),
		Kind:     kind,
		Platform: platform,
		Regions:  parseRegions(state.resolveList(value["regions"])),
	}
	shortID := value.string("shortId")
	if shortID == "" || !snapshot.IsSlug(product.Slug) || product.Name == "" || product.Kind == "" {
		return candidate{}, false
	}
	if image := state.resolve(value[`cover({"width":300})`]).string("src"); isImageURL(image) {
		product.ImageURL = &image
	}
	return candidate{
		ShortID: shortID,
		Product: product,
		Offers:  parseOffers(state, value, product.Slug),
	}, true
}

func normalizeProductType(sourceType, drmSlug, drmName string) (string, string) {
	switch sourceType {
	case "GIFTCARD":
		if drmName == "" {
			drmName = "Gift Card"
		}
		return "gift_card", drmName
	case "GAME":
		switch strings.Join(strings.Fields(strings.ToLower(drmSlug)), "-") {
		case "steam":
			return "game", "Steam"
		case "playstation", "playstation-network", "psn", "ps4", "ps5":
			return "game", "PlayStation"
		case "xbox", "xbox-live", "xbox-one", "xbox-series-xs":
			return "game", "Xbox"
		case "nintendo", "nintendo-eshop", "nintendo-switch", "nintendo-switch-2":
			return "game", "Nintendo"
		default:
			return "game", drmName
		}
	default:
		return "", ""
	}
}

func parseRegions(regions []entity) []snapshot.Region {
	out := make([]snapshot.Region, 0, len(regions))
	seen := make(map[string]bool, len(regions))
	for _, region := range regions {
		code := strings.ToLower(region.string("code"))
		name := region.string("name")
		if !snapshot.IsSlug(code) || name == "" || seen[code] {
			continue
		}
		seen[code] = true
		out = append(out, snapshot.Region{Code: code, Name: name})
	}
	return out
}

func isImageURL(image string) bool {
	parsed, err := url.Parse(image)
	if err != nil || parsed.Scheme != "https" || parsed.User != nil || parsed.Port() != "" ||
		parsed.Path == "" || parsed.Fragment != "" {
		return false
	}
	switch parsed.Hostname() {
	case "imgproxy.eneba.games", "images.eneba.com", "images.eneba.games", "assets.eneba.games", "static.eneba.games":
		return true
	default:
		return false
	}
}

func parseOffers(state apolloState, product entity, productSlug string) []observedOffer {
	var values []entity
	for _, field := range []string{"preferredAuction", "cheapestAuction"} {
		for _, key := range product.keys(field) {
			values = append(values, state.resolve(product[key]))
		}
	}
	if raw := product[`auctions({"first":1})`]; raw != nil {
		var auctions connection
		if err := json.Unmarshal(raw, &auctions); err == nil {
			for _, edge := range auctions.Edges {
				values = append(values, state.resolve(edge.Node))
			}
		}
	}

	offers := make([]observedOffer, 0, len(values))
	seen := make(map[string]bool, len(values))
	for _, value := range values {
		offer, ok := parseOffer(state, value, productSlug)
		if ok && !seen[offer.ID] {
			seen[offer.ID] = true
			offers = append(offers, offer)
		}
	}
	return offers
}

func parseOffer(state apolloState, value entity, productSlug string) (observedOffer, bool) {
	merchant := state.resolve(value["merchant"])
	seller := snapshot.Seller{
		Slug: merchant.string("slug"),
		Name: merchant.string("displayname"),
	}
	if seller.Name == "" {
		seller.Name = merchant.string("displayName")
	}
	if stock := value.boolean("isInStock"); stock != nil && !*stock {
		return observedOffer{}, false
	}
	if preorder := value.boolean("isPreOrder"); preorder != nil && *preorder {
		return observedOffer{}, false
	}
	id := value.string("id")
	price := state.money(value, "price")
	if id == "" || price == nil || !snapshot.IsSlug(seller.Slug) || seller.Name == "" {
		return observedOffer{}, false
	}
	return observedOffer{
		ID:     id,
		Seller: seller,
		Offer: snapshot.Offer{
			ProductSlug:                productSlug,
			SellerSlug:                 seller.Slug,
			PriceCents:                 *price,
			MSRPCents:                  state.money(value, "msrp"),
			PromotionalPriceCents:      state.money(value, "promotionalPrice"),
			MSRPDiscountPercent:        value.percent("msrpDiscountPercent"),
			PromotionalDiscountPercent: value.percent("promotionalDiscountPercent"),
		},
	}, true
}

func (state apolloState) money(record entity, field string) *int64 {
	for _, key := range record.keys(field) {
		var args struct{ Currency string }
		_ = arguments(key, &args)
		if args.Currency != "" && args.Currency != "EUR" {
			continue
		}
		money := state.resolve(record[key])
		if money.string("currency") != "EUR" {
			continue
		}
		var amount *int64
		if err := json.Unmarshal(money["amount"], &amount); err == nil && amount != nil && *amount >= 0 {
			return amount
		}
	}
	return nil
}

func (record entity) boolean(field string) *bool {
	var value *bool
	if err := json.Unmarshal(record[field], &value); err != nil {
		return nil
	}
	return value
}

func (record entity) percent(field string) *int {
	key := field
	keyed := field + `({"currency":"EUR"})`
	if record[keyed] != nil {
		key = keyed
	}
	var percent *int
	if err := json.Unmarshal(record[key], &percent); err != nil || percent == nil || *percent < 0 || *percent > 100 {
		return nil
	}
	return percent
}
