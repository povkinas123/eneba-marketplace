# 0011. Server-driven homepage blocks

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Merchandising needs to change homepage order, titles, and visibility through PostgreSQL. Sections draw from different data and can fail independently. The storefront still needs to render when a section is slow or when the API and web deploy at different times.

## Decision

Store the layout in `home.home_blocks`. The layout endpoint returns enabled descriptors in database order, with open-ended block types. Each block has a Go provider and a typed payload endpoint. The web feature uses the layout as returned, recognizes supported types through its registry, and loads each block inside its own Suspense and error boundary.

Fetch the layout on each request. Revalidate successful block payloads after 60 seconds with a tag per block ID. Use a PostgreSQL materialized view for 30-day bestseller quantities and refresh it concurrently on startup and every five minutes. Read availability and pricing from the live catalog when serving the ranked products. [Homepage architecture](../architecture.md#homepage)

## Alternatives

A frontend layout would require a web deployment for merchandising changes. A single API response with every block's content would tie the initial render to the slowest provider and require an envelope for partial failures. Computing sales ranks on every request would keep rankings current at the cost of repeating an aggregate over order history.

## Consequences

Database layout edits take effect on the next request. Payload updates follow the block revalidation interval, and bestseller ranks also follow the refresh schedule. A new block type needs both a Go provider and a renderer. An older web deployment skips an unknown descriptor while continuing to render the supported blocks. [Development guide](../development.md#homepage-and-store-smoke-tests)
