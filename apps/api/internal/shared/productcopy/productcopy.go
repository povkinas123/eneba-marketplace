package productcopy

import (
	"fmt"
	"strings"
)

const revealKey = "Open Orders in your account, select the fulfilled order, and choose Reveal key."

var demoGames = []struct {
	title       string
	description string
}{
	{"Orbit Workshop", "Run a repair station above a distant world. Rebuild damaged ships, organize your tools, and keep the orbital workshop running as new jobs arrive."},
	{"Mosslight Harbor", "Guide a small ferry between foggy islands, carry supplies to remote villages, and follow lantern signals to find safer passages through the harbor."},
	{"Anvil Moon", "Reassemble a lunar forge by redirecting heat, rotating machinery, and fitting its scattered parts together before the next eclipse."},
	{"Paper Caravan", "Race a convoy of folded-paper vehicles through desert canyons. Catch the wind on exposed ridges and take shortcuts through shifting dunes."},
	{"Quiet Current", "Manage a floating research station. Balance power, repair weather instruments, and place listening buoys to track changes beneath the ice."},
	{"Cinder Observatory", "Defend a mountain observatory from creatures drawn to its signal. Fight through ashfall and restore each telescope before the sky clears."},
	{"Cloud Orchard", "Explore orchards suspended above the clouds. Tend unusual fruit trees, learn the islands' weather patterns, and reconnect settlements by airship."},
	{"Amber Circuit", "Rewire a city district one circuit at a time. Route power between switches and relays to bring stalled elevators, signs, and tram lines back online."},
	{"Tin Comet", "Pilot handmade spacecraft through debris fields and abandoned stations. Balance speed and fuel as you race for the next checkpoint."},
	{"Tidal Library", "Maintain a coastal library that floods with each tide. Move collections to dry floors, plan restoration work, and keep reading rooms open."},
	{"Lantern Foundry", "Carry a portable forge through dark factory floors. Cast tools from salvaged metal and fight your way back to the furnaces that keep the district lit."},
	{"Bramble Signal", "Hike through an overgrown radio network. Follow fragments of old broadcasts, meet the people still listening, and repair the route home."},
	{"Saltglass Station", "Restore a railway station buried in salt. Work out how the mirrors, gates, and pressure plates fit together to reopen its platforms."},
	{"Last Kite", "Race wind-powered boards across coastal ridges. Time turns around gusts and choose when to risk a faster route across open sand."},
	{"Fern Assembly", "Build a greenhouse from salvaged modules. Balance water, warmth, and light while you cultivate plants for an expanding settlement."},
	{"Indigo Switchyard", "Fight through a rail yard at night while moving trains cover and reveal new routes. Use the switches to reach stranded crews."},
	{"Sundial County", "Explore a farming county where old sundials open paths at different hours. Interview residents and piece together the story of a missing survey team."},
	{"Pebble Relay", "Solve relay puzzles by sending pebbles through ramps, chutes, and timed gates. Arrange each route so its stones arrive in the right order."},
	{"Copper Meadow", "Race compact off-road cars through rain-soaked fields and steep farm tracks. Pick lines that hold grip as each lap wears down the course."},
	{"Stillwater Atlas", "Survey a lake district from a small field camp. Manage equipment, plan boat routes, and combine your depth readings into a working atlas."},
}

// DemoGameTitles returns titles in synthetic catalog order.
func DemoGameTitles() []string {
	titles := make([]string, len(demoGames))
	for index, game := range demoGames {
		titles[index] = game.title
	}
	return titles
}

// ForProduct provides copy for games and gift cards whose details are missing.
func ForProduct(slug, name, platform, kind, region string) (string, []string) {
	platform = strings.TrimSpace(platform)
	platformKey := strings.ToLower(platform)
	if kind == "" {
		switch platformKey {
		case "steam", "playstation", "xbox", "nintendo":
			kind = "game"
		case "gift card":
			kind = "gift_card"
		}
	}

	switch kind {
	case "game":
		return gameCopy(slug, name, platform, platformKey, region)
	case "gift_card":
		return giftCardCopy(slug, name)
	default:
		return "", nil
	}
}

func gameCopy(slug, name, platform, platformKey, region string) (string, []string) {
	description := name + " is a digital game delivered as a download key."
	if platform != "" {
		description = fmt.Sprintf("%s is a digital game for %s, delivered as a download key.", name, platform)
	}
	steps := []string{revealKey}
	if title, _, hasEdition := strings.Cut(name, " · "); hasEdition && strings.HasPrefix(slug, "demo-"+platformKey+"-") {
		for _, game := range demoGames {
			if game.title == title {
				description = game.description
				steps[0] += " The demo key is a sample. Use the platform directions below for an eligible retail key."
				break
			}
		}
	}
	if region != "" && !strings.EqualFold(region, "global") {
		steps[0] += " Check that your account meets the listing's region requirements."
	}
	return description, append(steps, platformSteps(platformKey)...)
}

func giftCardCopy(slug, name string) (string, []string) {
	if issuer, amount, ok := strings.Cut(name, " Gift Card · €"); ok && strings.HasPrefix(slug, "demo-gift-cards-") {
		return fmt.Sprintf("A €%s demo gift card for %s. Use it to preview a gift card purchase and key delivery.", amount, issuer), []string{
			"Open Orders in your account and select the fulfilled order.",
			"Choose Reveal key to view the demo code. It has no redeemable balance.",
		}
	}
	return name + " is a digital gift card delivered as a code. Check the listing for the card's value, currency, and region.", []string{
		revealKey,
		"Sign in to the gift card issuer's store or app with an account that meets the card's currency and region requirements.",
		"Open the issuer's gift card redemption page, enter the code, and confirm the balance or credit shown.",
	}
}

func platformSteps(platform string) []string {
	switch platform {
	case "steam":
		return []string{
			"Sign in to the Steam desktop app. Open Games and select Activate a Product on Steam.",
			"Enter the key and follow the prompts. Open your Steam Library to install the game.",
		}
	case "playstation":
		return []string{
			"Sign in to PlayStation Store with your PlayStation account. Open your profile menu and select Redeem Code.",
			"Enter the 12-digit code and select Continue. After redeeming it, open your game library to download the game.",
		}
	case "xbox":
		return []string{
			"Open redeem.microsoft.com and sign in with the Microsoft account you use on Xbox.",
			"Enter the code and confirm the redemption. Open your Xbox library to install the game.",
		}
	case "nintendo":
		return []string{
			"Open Nintendo eShop on your Nintendo Switch with the Nintendo Account you use to play.",
			"Select Enter Code, enter the download code, and confirm the title to start the download.",
		}
	default:
		return []string{
			"Sign in to the store or launcher for the platform shown on the listing.",
			"Use the platform's code redemption option, confirm the title, and install it from your library.",
		}
	}
}
