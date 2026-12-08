# 0012. Server-rendered store and live facet previews

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

The store needs shareable filters, exact result totals, and consistent numbered pages. Price slider movement should update counts without replacing the product grid until the shopper commits a range.

## Decision

Go owns the catalog query and facets. A listing response reads the page and its facets in a single read-only repeatable-read transaction. The cheapest active offer with available stock determines each product's price. An active sold-out product remains visible in unpriced listings. Counts exclude the constraint for their own facet and include every other committed constraint.

The Next.js server reads the listing directly from Go. A committed filter, sort, or page change navigates to the new URL and re-renders the listing on the server. Price slider drafts stay local and use the same-origin facets operation. The browser sends preview requests at most once every 150 ms.

## Alternatives

A browser JSON product feed would require a second listing transport and separate handling for the first page render. Updating on every slider movement would cause frequent URL writes and render product pages that the shopper may never see. Facets could be computed from the current page, which would undercount results and hide options available on other pages.

## Consequences

The URL is enough to reconstruct the listing after reload or sharing. Changes to filters and facets share the Go contract. Exact facet counts can read more products than a limited sorted page. The listing uses a transaction-local custom plan so a generic plan cannot discard its ordered index scans. [Catalog query plans](../development.md#catalog-query-plans)
