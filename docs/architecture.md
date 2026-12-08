# Architecture

The browser sends application requests to Next.js. The Next.js server renders pages and handles same-origin API requests. Go owns the HTTP contract, feature logic, and operation registration. PostgreSQL stores marketplace data. Compose publishes the web and PostgreSQL ports on loopback for local development. Go serves HTTP on the Compose network.

## Feature ownership

Both apps reserve `home`, `catalog`, `search`, `cart`, `checkout`, `orders`, `account`, and `auth`.

| App | Feature code | Composition and shared code |
| --- | --- | --- |
| Next.js | `apps/web/src/features/<feature>` | `src/app` composes pages and routes. `src/lib` holds shared infrastructure such as API wrappers. |
| Go | `apps/api/internal/features/<feature>` | `cmd/api` starts the process. `internal/httpapi` sets up Huma, registers routes, and holds the operational health endpoint. |

Features can import their own code and shared infrastructure. Compose work spanning multiple features in route or HTTP composition code. Keep shared infrastructure independent of individual features. The shared ESLint flat config resolves aliases and relative imports and enforces the web boundaries. Go uses golangci-lint's depguard to block sibling feature packages, including stores and database packages. An architecture test also checks sibling imports and shared dependency direction. [Shared lint and formatting ADR](adr/0004-shared-lint-and-formatting.md)

## Shared UI and theme

`@repo/components` owns reusable presentational primitives and marketplace UI. Web routes and features supply display data, links, event handlers, and business behavior. Reusable UI imports use explicit package subpaths, such as `@repo/components/product-card`. Static components can render on the server. Interactive controls use Base UI through client entry points.

The web root layout composes Header and Footer and the home page composes ProductCard with local fixture data. Next.js transpiles `@repo/components`, imports its generated theme CSS, and registers the package source with Tailwind v4 `@source`. Storybook imports the same CSS and scans the same component source. [Shared library ADR](adr/0007-shared-component-library.md) · [Generated theme ADR](adr/0008-generated-theme-and-accessibility-checks.md) · [Eneba design reference](design/eneba-reference.md)

## PostgreSQL

`cmd/api` opens and pings a pgx connection pool before serving HTTP and closes it after shutdown. The shared `internal/platform/db` package handles configuration and pool creation. The `migrate up` subcommand uses embedded migrations from `internal/platform/migrations` and serializes migration runners with a PostgreSQL advisory lock. In Compose, the migration service runs after database initialization, and the API starts after migration succeeds.

Features own their stores and generated sqlc packages. Catalog reads active products by slug through its store. Search reads catalog data and can use the trigram index on active product names. See the [PostgreSQL ADR](adr/0009-postgresql-storage-and-migrations.md) for reservation and ownership rules and the [development guide](development.md#database-commands) for the local workflow.

### Initial marketplace schema

```mermaid
erDiagram
    ACCOUNT_PROFILES |o--o{ CART_CARTS : owns
    CART_CARTS ||--o{ CART_ITEMS : contains
    CART_CARTS ||--o{ CHECKOUT_ATTEMPTS : starts
    ACCOUNT_PROFILES ||--o{ CHECKOUT_ATTEMPTS : owns_through_cart
    CHECKOUT_ATTEMPTS ||--o| ORDERS_ORDERS : creates
    ORDERS_ORDERS ||--o{ ORDERS_ITEMS : contains
    CATALOG_PRODUCTS ||--o{ CATALOG_OFFERS : has
    CATALOG_SELLERS ||--o{ CATALOG_OFFERS : lists
    CATALOG_OFFERS ||--o{ CART_ITEMS : appears_in
    CATALOG_OFFERS ||--o{ ORDERS_ITEMS : purchased_as
    CATALOG_OFFERS ||--o{ CATALOG_KEYS : stocks
    CHECKOUT_ATTEMPTS |o--o{ CATALOG_KEYS : reserves
    ORDERS_ITEMS |o--o{ CATALOG_KEYS : receives
    HOME_SECTIONS ||--o{ HOME_SECTION_PRODUCTS : contains
    CATALOG_PRODUCTS ||--o{ HOME_SECTION_PRODUCTS : featured_in
```

The local seed populates catalog products, sellers, offers, and synthetic inventory. Home blocks map to sections and ordered product placements. The additive `home.banners` table stores ordered banner records. [Catalog snapshot ADR](adr/0010-local-catalog-snapshot.md)

Each seller can publish one offer per catalog product. An offer has a price and can hold multiple individual license keys. Carts group quantities by offer, checkout attempts belong to the profile that owns the cart, and an attempt can create at most one order. Order lines retain the product name, seller name, and unit price at purchase.

Home owns the `home` schema because section titles and placement order belong to storefront merchandising. A product can appear in several sections, each with a different position. Every placement references the original catalog product.

Commerce records use stable profile IDs. The auth feature will add Better Auth's `user`, `session`, `account`, and `verification` tables in an `auth` schema and link profiles to `auth."user"` through a unique foreign key. [PostgreSQL ADR](adr/0009-postgresql-storage-and-migrations.md#future-authentication)

## HTTP contract

Huma registers `GET /v1/healthz` on chi. The liveness operation returns `200` with `{"status":"ok"}`. The API’s `openapi` subcommand uses the same registration as the HTTP server and can run without a database. The resulting `packages/api-client/openapi.json` generates `src/schema.generated.ts` with `openapi-typescript`. The package exports `createApiClient`, which uses those types with `openapi-fetch`.

## Health request paths

| Caller | Path |
| --- | --- |
| Server Component | The home health panel waits for an incoming request. The server-only wrapper calls `GET /v1/healthz` directly on Go using `API_ORIGIN`. Next renders the result in the initial HTML. |
| Client Component | The health button uses the browser wrapper, which builds its base URL from the current origin and `/api`. The typed operation becomes `GET /api/v1/healthz`. The Next catch-all Route Handler dispatches the allowlisted operation with the server wrapper and returns Go’s JSON status. |

The health request uses uncached responses. The proxy responds with `404` for unknown paths, `405` for unsupported writes, `502` when it cannot reach Go, and `504` on an upstream timeout. Add future browser operations explicitly to the versioned Route Handler.

The Compose web container reads `API_ORIGIN=http://api:8080` at runtime. The Go service listens on the Compose network, where its health can be probed from a container. The frontend image can build before Go starts.

See the [OpenAPI and Next.js proxy ADR](adr/0003-openapi-and-next-proxy.md) and the [development guide](development.md).
