# Eneba design reference

## Capture

Captured on 2026-12-08 in Chromium at 1440 × 900 and 390 × 844 CSS pixels, with a device scale factor of 1. The desktop locale control displayed English US and EUR. All three pages loaded at both sizes. Prices, sellers, and promotional placements can change between visits.

| Page | Areas inspected |
| --- | --- |
| [Homepage](https://www.eneba.com/us/) | Header, search, categories, section headings, and footer groups |
| [Games listing](https://www.eneba.com/us/store/games) | Product card, price and cashback, sort and filters, and button states |
| [Elden Ring product page](https://www.eneba.com/us/steam-elden-ring-pc-steam-key-united-states) | Product title, featured offer, seller rows, and purchase actions |

To repeat the capture, open each page in a signed-out Chromium session with JavaScript enabled. Wait for `document.fonts.ready`. On the product page, scroll to the offer section and wait for an individual seller's purchase action to appear. Locate controls by their labels or roles. Read colors, font properties, padding, gaps, borders, radii, and shadows with `getComputedStyle`. Use `getBoundingClientRect` for dimensions. Use a pointer for hover and press, and Tab for keyboard focus.

## Measured styles

| Role or element | Observed value |
| --- | --- |
| Page and text | Purple `#4618ac` and white `#ffffff` on all three pages |
| Card and promotion | Card surface `#1f0a4d` and 1px mint `#63e3c2` border on the cashback example |
| Filter and featured offer | Purple `#5825cc` surface. Desktop navigation uses black at 25% opacity and the footer uses black at 70% opacity over the page. |
| Primary button | Yellow `#fad318` with black `#000000` text |
| Outline button | Transparent background and 1px white border with white text |
| Base type | `metropolis, Arial, Helvetica, sans-serif`, 16px / 24px at weight 400 |
| Home and listing headings | 30px / 37.5px at weight 700 on desktop. On mobile, home section headings use 20px / 25px and the listing title uses 24px / 30px. |
| Product and offer headings | Product title 26px / 32.5px at weight 700 on desktop and 16px / 20px on mobile. Desktop offer headings use 18px / 22.5px at weights 700 and 800. |
| Control type | Purchase labels 15px / 15px at weight 800. Desktop search uses 19px / 19px at weight 800. Mobile search uses 16px / 16px at weight 800. |
| Corners | Product cards, purchase buttons, price fields, and featured offer surface use 0px radius. The mobile sort and filter trigger uses 35px radius. |
| Depth | No shadow on the sampled card or purchase buttons. Featured offer shadow `0 3px 9px rgba(0, 0, 0, 0.25)`. Price field shadow `inset 0 1px 3px #1f0a4d`. |

## Component anatomy and states

- **Header and footer.** The desktop header places brand, search, region, account, and shopping actions above a darker navigation strip. The header measures 1240 × 147px with 20px inline padding. The category strip is 50px high and the search input is 55px high. At 390px the header becomes a 56px icon-led bar with a 1px deep-purple bottom border. The footer groups secondary links over a darker surface and stacks them down the mobile page. [Homepage](https://www.eneba.com/us/)
- **Product card.** The desktop sample pairs portrait artwork and platform treatment with title, region, current and previous prices, cashback, and two stacked actions. The sample measures 225 × 459px, with 15px content padding, 10px between actions, and a 20px listing grid gap. At 390px the sample becomes a 350 × 143px horizontal card with 8px inner padding and an outlined cart control. [Games listing](https://www.eneba.com/us/store/games)
- **Offer row.** Desktop rows put seller and rating on the left and price, cashback, and purchase action on the right with 15px gaps. The measured standard row content was 940 × 69px. On mobile the seller and price blocks stack over the purchase action. The standard sample was 350 × 174px with 10px gaps. A separate featured panel uses 20px top and side padding, 15px bottom padding, and a shadow. [Elden Ring product page](https://www.eneba.com/us/steam-elden-ring-pc-steam-key-united-states)
- **Filters.** The desktop listing uses a 220px sidebar with collapsible groups and 20px inline heading padding. Price limits sit side by side in 40px-high recessed fields. The listing also shows sorting, applied filters, and checkbox groups. At 390px the listing exposes a 38px-high rounded sort and filter trigger and a 300px-wide filter panel. [Games listing](https://www.eneba.com/us/store/games)
- **Buttons.** Desktop purchase actions are 35px high with 10px inline padding. The filled action marks the primary purchase and the outline marks an alternate action or an individual desktop seller action. The sampled filled button darkened during press and changed color when reached by Tab. The immediate hover sample matched its resting background. A disabled purchase action was not available in the sample. [Games listing](https://www.eneba.com/us/store/games) · [Elden Ring product page](https://www.eneba.com/us/steam-elden-ring-pc-steam-key-united-states)

## Homepage blocks

The project uses its own theme, banner artwork, and catalog data. The block designs follow these storefront placements. [Eneba homepage](https://www.eneba.com/us/)

| Block | Storefront placement | Project adaptation |
| --- | --- | --- |
| `hero_banner` | Promotional carousel | Responsive campaign artwork and titles from the banner table. |
| `deals` | Cheap Games promotion and product cards | Deal cards with current price and labelled MSRP. |
| `bestsellers` | Top games and bestselling gift-card rows | Product cards ordered by recent units sold. |
| `new_releases` | Upcoming games discovery section | Product cards for already released titles, ordered by editorial release date. |
| `category_tiles` | Categories grid | Tiles for the enabled storefront collections. |

## Store page

The store pairs a four-column grid on wide screens with a filter sidebar. Platform and region are open by default. Price, genre, and type use disclosures. On mobile, the grid uses two columns and the filters open in a bottom drawer. Each card shows the platform, activation region, and starting price or sold-out status. Gift cards carry a badge on the artwork.

The All products, Games, and Gift cards shortcuts share the URL-backed type filter with the sidebar and drawer. Changing the type keeps the other filters and sort order and returns to the first results page.

## Product page

The product page adapts the reference's gallery and details columns, elevated featured offer, and full-width seller comparison to the project theme. On mobile the gallery, compatibility details, and seller rows stack. The best available offer is featured and identified in the comparison. Each row shows seller rating, units sold, price, and available stock.

`ProductGallery` adds a keyboard-accessible gallery with thumbnails and a cover fallback to the shared component library. Catalog `ProductDetails` and `OfferList` compose the product information and comparison with shared `OfferRow`, `Price`, `Badge`, `Button`, and `Disclosure`. Orbit Workshop uses original project artwork. [Reference product page](https://www.eneba.com/us/steam-elden-ring-pc-steam-key-united-states)

## Theme adaptations

The package keeps the purple and yellow palette, strong price and action hierarchy, and compact spacing. Its light page uses `#f7f3ff` and its dark page uses `#241047`. Those colors, the system sans stack, and the sample content and artwork are project choices. The reference captures the public storefront's purple presentation.

| Observed cue | Package tokens and adaptations |
| --- | --- |
| Deep canvas, card surfaces, raised offer, and high-contrast type | `background`, `surface`, `surface-raised`, `foreground`, `muted`, `border`, and `control` provide semantic pairs in both modes. |
| Yellow action, mint promotional detail, and price signals | `primary`, `primary-hover`, `primary-active`, and `primary-foreground` style purchase actions. `accent`, `accent-foreground`, `success`, `discount`, and `danger` give status treatments their own roles. A dedicated `focus` token makes keyboard position visible. |
| Type scale, spacing, corners, and depth | Caption, body, label, title, and display roles carry the type hierarchy. Standard spacing increments and a named gutter replace individual site measurements. Control, card, and pill radii and card and overlay shadows define reusable values. |

## Checkout

On desktop, payment sits beside a sticky order summary. On mobile, the summary
appears first and a bottom bar keeps the total and payment button visible. The
button includes the current EUR total in both layouts. The order summary lists
each item, seller, quantity, and line total, and explains when digital keys
become available.
