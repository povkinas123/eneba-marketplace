# 0014. Product pages and seller offer caching

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Product copy and gallery images change less frequently than offer prices and stock. Homepage, store, and search need a canonical destination with crawlable metadata and a real HTTP 404 for missing products. The cart feature is scheduled separately.

## Decision

Render `/p/[slug]` with on-demand incremental static regeneration and a 60-second route interval. A per-render React cache shares two parallel, typed Go reads between the page and its metadata. Cache details for one hour under `product:<slug>` and offers for 60 seconds under `product-offers:<slug>`. Resolve the upstream status before streaming. Return 404 for an unknown or inactive product and fail regeneration on a transient upstream error so Next.js can keep the last successful page.

Use the offer response for the featured price, stock, and in-stock `AggregateOffer` metadata. Report stock from available keys and seller sales from placed and fulfilled order quantities, using separate aggregates.

Compose the route's offer action with the cart feature's public `addOfferToCart({ offerId, quantity: 1 })` export. The temporary implementation reports that cart is unavailable. The exact offer selection lives in page state and makes no cart or inventory mutation.

## Alternatives

- **Request-time rendering on every visit.** This would make every page request wait on Go and give the route no previously rendered response to serve during a transient outage.
- **A single detail and offers response.** Coupling the reads would require updating editorial content on the offer schedule and would prevent independent invalidation.
- **Client-side offer loading.** A browser fetch would delay seller comparison and leave the initial HTML without the same offer set used for structured data.

## Consequences

The web build can run before Go starts. Prices and stock can be briefly stale between regenerations. Checkout must validate them again once the real cart and checkout are connected. The old `/product/[slug]` permanently redirects to the canonical route. [Product architecture](../architecture.md#product-details-and-offers)
