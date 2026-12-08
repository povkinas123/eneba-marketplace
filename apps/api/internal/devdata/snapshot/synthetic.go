package snapshot

import (
	"fmt"
	"strings"
)

const ProductsPerCategory = 80

type Category struct {
	Slug     string
	Listing  string
	Platform string
	Title    string
}

func Categories() []Category {
	return []Category{
		{Slug: "steam", Listing: "/store/steam-games", Platform: "Steam", Title: "Steam games"},
		{Slug: "playstation", Listing: "/store/psn-games", Platform: "PlayStation", Title: "PlayStation games"},
		{Slug: "xbox", Listing: "/store/xbox-games", Platform: "Xbox", Title: "Xbox games"},
		{Slug: "nintendo", Listing: "/store/nintendo-games", Platform: "Nintendo", Title: "Nintendo games"},
		{Slug: "gift-cards", Listing: "/store/gaming-gift-cards", Title: "Gift cards"},
	}
}

func NewSynthetic() Snapshot {
	rating := 490
	value := Snapshot{
		Version: Version, Source: Synthetic, Currency: Currency,
		Sellers: []Seller{{Slug: "demo-store", Name: "Demo Store", RatingHundredths: &rating}},
		Banners: DemoBanners(),
	}
	titles := []string{
		"Orbit Workshop", "Mosslight Harbor", "Anvil Moon", "Paper Caravan", "Quiet Current",
		"Cinder Observatory", "Cloud Orchard", "Amber Circuit", "Tin Comet", "Tidal Library",
		"Lantern Foundry", "Bramble Signal", "Saltglass Station", "Last Kite", "Fern Assembly",
		"Indigo Switchyard", "Sundial County", "Pebble Relay", "Copper Meadow", "Stillwater Atlas",
	}
	editions := []string{"Standard", "Deluxe", "Complete", "Collector"}
	denominations := []int{5, 10, 15, 20, 25, 30, 40, 50, 60, 75}
	regions := []Region{
		{Code: "global", Name: "Global"},
		{Code: "europe", Name: "Europe"},
		{Code: "lithuania", Name: "Lithuania"},
	}
	genres := []Genre{
		{Code: "action", Name: "Action"},
		{Code: "adventure", Name: "Adventure"},
		{Code: "puzzle", Name: "Puzzle"},
		{Code: "racing", Name: "Racing"},
		{Code: "simulation", Name: "Simulation"},
	}
	for _, category := range Categories() {
		block := HomeBlock{Slug: "demo-" + category.Slug, Title: category.Title}
		for index := range ProductsPerCategory {
			title := titles[index%len(titles)]
			artFile := "cover.webp"
			product := Product{
				Slug: fmt.Sprintf("demo-%s-%02d", category.Slug, index+1),
				Name: fmt.Sprintf("%s · %s", title, editions[index/len(titles)]),
				Kind: "game", Platform: category.Platform,
				Regions: []Region{regions[index%len(regions)]},
			}
			price := int64(499 + index*53)
			if category.Slug == "gift-cards" {
				value := denominations[index%len(denominations)]
				title = titles[index/len(denominations)]
				artFile = "gift-card.webp"
				product.Kind, product.Platform = "gift_card", "Gift Card"
				product.Name = fmt.Sprintf("%s Gift Card · €%d", title, value)
				price = int64(value * 100)
			} else {
				product.Genres = []Genre{genres[index%len(genres)]}
				if index%4 == 0 {
					product.Genres = append(product.Genres, genres[(index+1)%len(genres)])
				}
			}
			artDirectory := strings.ReplaceAll(strings.ToLower(title), " ", "-")
			imageURL := "/seed/products/" + artDirectory + "/" + artFile
			product.ImageURL = &imageURL
			if product.Slug == "demo-nintendo-01" {
				addOrbitWorkshopDetails(&product, imageURL)
			}
			offer := Offer{ProductSlug: product.Slug, SellerSlug: "demo-store", PriceCents: price}
			if product.Kind == "game" && index%5 == 0 {
				msrp := price * 2
				discount := 50
				offer.MSRPCents, offer.MSRPDiscountPercent = &msrp, &discount
			}
			value.Products = append(value.Products, product)
			value.Offers = append(value.Offers, offer)
			if index < 8 {
				block.ProductSlugs = append(block.ProductSlugs, product.Slug)
			}
		}
		value.HomeBlocks = append(value.HomeBlocks, block)
	}
	return value
}

func addOrbitWorkshopDetails(product *Product, cover string) {
	description := "Run a repair station above a distant world. Rebuild damaged ships, organize your tools, and keep the orbital workshop running as new jobs arrive."
	product.Description = &description
	product.Gallery = []ProductImage{
		{URL: cover, Alt: "An orbital workshop above a planet"},
		{URL: "/seed/products/orbit-workshop/workshop.webp", Alt: "A workbench and repair tools inside the space workshop"},
	}
	product.ActivationSteps = []string{
		"Open Nintendo eShop on your Nintendo Switch with the Nintendo Account you use to play.",
		"Choose Enter Code and enter the download code supplied with your purchase.",
		"Confirm the title and follow the prompts to download it.",
	}
}

func DemoBanners() []Banner {
	return []Banner{
		{Slug: "demo-featured-catalog", Title: "Explore the catalog", ImageURL: "/seed/banners/catalog.png", Href: "/"},
		{Slug: "demo-featured-gift-cards", Title: "Find a gift card", ImageURL: "/seed/banners/gift-cards.png", Href: "/"},
	}
}
