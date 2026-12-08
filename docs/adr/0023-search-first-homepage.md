# 0023. Search-first homepage

- **Status** Proposed
- **Date** 2026-12-09
- **Supersedes** [0011](0011-server-driven-homepage.md)

## Context

Shoppers need a direct path to a known title and a quick way to start browsing. Merchandising still needs database control over section visibility, titles, and editorial order.

## Decision

Give the homepage a fixed introduction with the shared search interaction and filtered catalog links. Place enabled bestseller sections directly below it. When a bestseller section has no ranked products, show up to four available catalog games under Explore games. Render the remaining enabled sections in their database order. Retain the block registry, independent loading and error boundaries, and caching policy from decision 0011.

## Alternatives

Putting search only in the global header keeps the homepage focused on campaigns. A database-managed search block would put the primary search entry under editorial controls.

## Consequences

Shoppers see search first on the homepage and use the header search elsewhere. Merchandising can disable the bestseller shelf and continues to control the order of the other sections through the database.
