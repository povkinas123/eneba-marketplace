# 0013. PostgreSQL catalog search

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

The same catalog must support partial titles, misspellings, and curated aliases from every page. Full search results must use the store's inventory, pricing, filters, and facets. Suggestions need a lightweight browser request.

## Decision

Store the normalized title and aliases in a generated `search_text` column and index active rows with GIN trigrams. Select candidates by prefix and word similarity, then score them with a shared PostgreSQL function that also considers full-text rank. Set the word similarity threshold locally within search transactions. Use the same candidate rules for catalog results and facets.

Use a same-origin suggestion request from the shared header and fetch full search results on the Next.js server. The URL keeps the original query until the shopper chooses a correction. Search result links use the catalog's server-rendered product route. [Search query plans](../development.md#search-query-plans)

## Alternatives

- **Meilisearch.** A separate search service and a second product index would need deployment, catalog synchronization, and recovery procedures.
- **Typesense.** A separate search cluster would also need a product-index pipeline and operational ownership alongside PostgreSQL.

## Consequences

The database is the search source of truth. Updating a product title or its curated aliases refreshes the indexed text in the same write. Search and catalog filters see the same product and offer data. Query plans remain sensitive to term selectivity and the cost of inventory joins.
