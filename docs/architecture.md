# Architecture

The browser sends application requests to Next.js. The Next.js server renders pages and handles same-origin API requests. Go owns the HTTP contract, feature logic, and operation registration. PostgreSQL stores marketplace data. Compose publishes the web and PostgreSQL ports on loopback for local development. Go serves HTTP on the Compose network.

## Hosted deployment

Independent Vercel Hobby projects serve Next.js and the Go API. Both runtimes use Neon's TLS connection pooler. Browsers use the same-origin Next.js app and proxy. Go reads Better Auth keys and can send signed email callbacks through the canonical storefront origin. Stripe Workbench posts signed sandbox events directly to the production API.

An operator applies Goose migrations over the direct Neon connection before deploying. The API's `/healthz` and the storefront's `/api/healthz` report deployment revisions. After a `main` push passes CI, an operator releases the API and storefront at that revision, compares both production revisions, and runs browser smoke. Catalog previews use the public read path and leave authentication and checkout to the canonical site.

In scheduled mode, the API uses authenticated Vercel Schedule requests to run due checkout reconciliation, optional email dispatch, and bestseller refresh. Stripe webhooks still settle completed payments as soon as the API receives them. Local Compose and the original Render topology retain persistent workers. [Deployment runbook](deployment.md) · [ADR 0021](adr/0021-vercel-api-hosting.md)

## Feature ownership

Both apps reserve `home`, `catalog`, `search`, `cart`, `checkout`, `orders`, `account`, and `auth`.

| App | Feature code | Composition and shared code |
| --- | --- | --- |
| Next.js | `apps/web/src/features/<feature>` | `src/app` composes pages and routes. `src/lib` holds shared infrastructure such as API wrappers. |
| Go | `apps/api/internal/features/<feature>` | `cmd/api` starts the process. `internal/httpapi` sets up Huma, registers routes, and holds the operational health endpoint. |

Features can import their own code and shared infrastructure. Compose work spanning multiple features in route or HTTP composition code. Keep shared infrastructure independent of individual features. The shared ESLint flat config resolves aliases and relative imports and enforces the web boundaries. Go uses golangci-lint's depguard to block sibling feature packages, including stores and database packages. An architecture test also checks sibling imports and shared dependency direction. [Shared lint and formatting ADR](adr/0004-shared-lint-and-formatting.md)

## Shared UI and theme

`@repo/components` owns reusable presentational primitives and marketplace UI. Web routes and features supply display data, links, event handlers, and business behavior. Reusable UI imports use explicit package subpaths, such as `@repo/components/product-card`. Static components can render on the server. Interactive controls use Base UI through client entry points.

The web root layout applies the theme and keeps the cart provider available across route changes. The `(shop)` layout composes the storefront header and footer. The `(auth)` layout gives sign-in, registration, and account recovery a compact header and a shared form card. Home product blocks reuse ProductCard. Next.js transpiles `@repo/components`, imports its generated theme CSS, and registers the package source with Tailwind v4 `@source`. Storybook imports the same CSS and scans the same component source. [Shared library ADR](adr/0007-shared-component-library.md) · [Generated theme ADR](adr/0008-generated-theme-and-accessibility-checks.md) · [Eneba design reference](design/eneba-reference.md)

The `(shop)` layout supplies the footer’s Browse and Your account link groups. Catalog previews show Browse. The shared Footer keeps the available groups visible at every viewport width and places them below the brand on mobile.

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

The local seed populates catalog products, sellers, offers, and synthetic inventory. Snapshot collections populate sections with ordered product placements. The `home.banners` table stores ordered banner records and `home.new_releases` stores editorial release dates. A migration inserts the initial layout in `home.home_blocks`. [Catalog snapshot ADR](adr/0010-local-catalog-snapshot.md)

Each seller can publish one offer per catalog product. An offer has a price and can hold multiple individual license keys. Carts group quantities by offer, checkout attempts belong to the profile that owns the cart, and an attempt can create at most one order. Order lines retain the product name, seller name, and unit price at purchase.

Home owns the `home` schema because section titles and placement order belong to storefront merchandising. A product can appear in several sections, each with a different position. Every placement references the original catalog product.

Commerce records use stable profile IDs. The auth feature will add Better Auth's `user`, `session`, `account`, and `verification` tables in an `auth` schema and link profiles to `auth."user"` through a unique foreign key. [PostgreSQL ADR](adr/0009-postgresql-storage-and-migrations.md#future-authentication)

## HTTP contract

Huma registers versioned operations on chi. The liveness operation `GET /v1/healthz` returns `200` with `{"status":"ok"}`. The API’s `openapi` subcommand uses the same registration as the HTTP server and can run without a database. The resulting `packages/api-client/openapi.json` generates `src/schema.generated.ts` with `openapi-typescript`. The package exports `createApiClient`, which uses those types with `openapi-fetch`.

## Homepage

The homepage places the storefront search in its opening section alongside links to the games catalog and platform filters. The global header provides the same search on other routes. The home feature receives the search and catalog links from route composition.

`GET /v1/home` reads enabled rows from `home.home_blocks` in database position order. The web homepage puts the enabled bestseller shelf directly below the opening section and keeps the remaining blocks in the returned order. Each known block fetches its own typed payload directly from Go and can stream independently. Next revalidates successful payloads after 60 seconds and tags them as `home:block:<id>`. Huma's layout schema keeps the type open so an older web deployment can skip an unknown type. [Search-first homepage ADR](adr/0023-search-first-homepage.md)

A provider failure returns a sanitized `503` and logs the block type on Go. If web cannot fetch a payload, that section shows an unavailable state while its siblings render. A payload `404` hides a block that was disabled since the layout was read. Enabled sections can show an empty state when their payload has no items.

An empty bestseller payload prompts the homepage to fetch up to four available games from the catalog for an Explore games shelf. Ranked products use the configured bestseller title when sales data is available.

`GET /v1/home` returns the following initial layout.

```json
{
  "blocks": [
    {
      "id": "hero-banner",
      "type": "hero_banner",
      "title": "Featured offers"
    },
    {
      "id": "deals",
      "type": "deals",
      "title": "Deals"
    },
    {
      "id": "bestsellers",
      "type": "bestsellers",
      "title": "Bestsellers"
    },
    {
      "id": "new-releases",
      "type": "new_releases",
      "title": "New releases"
    },
    {
      "id": "category-tiles",
      "type": "category_tiles",
      "title": "Categories"
    }
  ]
}
```

`GET /v1/home/blocks/hero_banner` returns banner data from the development seed.

```json
{
  "banners": [
    {
      "id": "demo-featured-catalog",
      "title": "Explore the catalog",
      "image_url": "/seed/banners/catalog.png",
      "href": "/"
    },
    {
      "id": "demo-featured-gift-cards",
      "title": "Find a gift card",
      "image_url": "/seed/banners/gift-cards.png",
      "href": "/"
    }
  ]
}
```

The Bestsellers provider reads 30-day quantities from placed and fulfilled orders in a materialized view, then checks the live catalog for an available offer. The API refreshes the view concurrently at startup and every five minutes under a database advisory lock. A refresh failure keeps the last committed view and the next tick retries. [Server-driven blocks ADR](adr/0011-server-driven-homepage.md)

## Store catalog

The store route reads `GET /v1/products` on the Next.js server using the typed Go client. The URL carries repeated platform, region, genre, and type filters, inclusive price bounds in euro cents, sort, and page. Pagination and committed filter changes render the new page through the same server path. Products, totals, and initial facets share one PostgreSQL snapshot.

An active product stays in the catalog when sold out. Price comes from its cheapest active offer with an available key. A price bound requires an available price. Facet counts combine filters with OR inside a dimension and AND across dimensions, then omit each facet's own selection when counting it. Price limits reflect the other filters.

The browser uses `GET /api/v1/products/facets` to preview counts while the price slider moves. The proxy dispatches to Go's typed `GET /v1/products/facets` operation. The draft stays local until release or keyboard commit, when the new URL triggers a server render. The product listing is available only through the server-to-Go path. [Store catalog ADR](adr/0012-store-catalog.md)

## Catalog search

The shared header sends debounced suggestion requests to `/api/v1/search/suggest` through the same-origin proxy. Next.js reads `GET /v1/search` directly on the server. Search results reuse the store's price, availability, filtering, and pagination logic. Search queries stay in the URL when the shopper changes sort, filters, or page.

PostgreSQL generates and indexes a normalized document from the product title and curated aliases. Suggestions and results use the same prefix and trigram rules and the same ranking expression. Initial facets and price previews apply the search scope before counting, even when a facet excludes its own selection. The correction link uses an unfiltered confidence check so catalog filters cannot turn an exact query into a spelling correction. [Search ADR](adr/0013-postgres-search.md)

## Product details and offers

Homepage and store cards, search results, and suggestions link to `/p/[slug]`. The legacy `/product/[slug]` route permanently redirects to it. The product route and metadata share parallel, server-only Go reads from `GET /v1/products/{slug}` and `GET /v1/products/{slug}/offers`. The latter returns active offers ordered by price, seller slug, and offer ID, including zero-stock offers. Stock counts available keys per offer. Seller sales count quantities across placed and fulfilled orders.

The catalog uses stored descriptions and activation steps when present. The product detail read fills each missing field using the same game and gift card copy as the synthetic snapshot generator. Demo gift card instructions explain how to reveal the sample code from a fulfilled order.

On-demand ISR revalidates the page after 60 seconds. The data cache tags details with `product:<slug>` for one hour and offers with `product-offers:<slug>` for 60 seconds. An upstream 404 from either read returns the styled product 404 before rendering. Transient errors fail the render so revalidation can retry. The featured price and structured data use in-stock offers. The offer action sends the exact offer ID and its displayed price to the cart. [Product page ADR](adr/0014-product-page.md)

## Cart

The guest browser stores offer IDs, requested quantities, and the last quoted unit prices in a versioned local record. The same client provider drives the header badge and `/cart`. Next.js Server Actions use the typed Go client to request an uncached quote before accepting a guest edit. A quote failure keeps the shopper's selections available for retry.

`POST /v1/cart/quote` resolves the selected offers against active catalog products and available keys. It returns integer EUR prices and the subtotal for fully fillable lines. Price changes appear alongside the previous price. A stock shortage preserves the requested quantity and excludes its line from the subtotal until the shopper resolves it.

The signed-in operations use profile-owned rows in `cart.carts` and `cart.items` and require a verified principal. Reads and quotes bypass shared caches. After sign-in, a Go transaction combines guest and account quantities and records a receipt scoped to the profile and guest cart UUID. Matching retries return the current cart. The browser clears its acknowledged snapshot and requests a fresh quote. A rejected merge keeps the guest snapshot for the shopper to resolve. [Cart and sign-in merge ADR](adr/0015-cart-intent-and-live-quotes.md)

## Authentication

```mermaid
sequenceDiagram
    participant Browser
    participant Next as Next.js
    participant Auth as Better Auth
    participant Go
    Browser->>Next: POST /api/auth/sign-in/email
    Next->>Auth: Check credentials and verified email
    Auth-->>Browser: Database session and HttpOnly cookie
    Browser->>Next: GET /api/v1/cart with cookie
    Next->>Auth: Validate session and mint Go JWT
    Next->>Go: GET /v1/cart with bearer JWT
    Go->>Next: GET /api/auth/jwks on key refresh
    Go->>Go: Verify JWT and resolve marketplace profile
    Go-->>Browser: Cart through Next's typed proxy
```

The account layout and signed-in Server Actions verify the live Better Auth session. Go uses `keyfunc` and `golang-jwt/v5` to verify EdDSA signatures and requires the expected issuer, audience, expiration, and a UUID subject. Cart handlers use the profile linked to that subject. Huma's bearer declaration describes the same enforcement in OpenAPI. [Identity ADR](adr/0016-better-auth-and-api-identity.md)

| Credential | Lifetime |
| --- | --- |
| Browser session | 7 days from sign-in |
| Go API JWT | 5 minutes from issuance |
| Email verification link | 24 hours |
| Password reset token | 30 minutes, single use |

Sign-out and reset revoke the relevant database sessions. A Go JWT minted before revocation can remain valid until its expiry.

### Threat model

- **CSRF.** Browser mutations use origin checks and host-only, HttpOnly, SameSite=Lax cookies with Secure on HTTPS. GitHub sign-in validates OAuth state and PKCE. The internal email POST authenticates the raw request with a separate HMAC key.
- **Token leakage.** JWTs travel only between Next.js and Go. Auth and protected API responses bypass shared caches, and link landing pages suppress the referrer. Access logs and test artifacts omit credentials and link query strings. Go obtains public keys from its configured JWKS URL.
- **Account enumeration.** Valid signup and enabled reset submissions return the same success response for known and unknown addresses. Database-backed limits throttle auth forms. When configured, email delivery runs after the response. Ingress must replace any configured client IP header before forwarding traffic.

### Demo authentication without email

The separate sandbox deployment can opt into `DEMO_AUTH_WITHOUT_EMAIL=true` in the frontend's Vercel Production environment. In this mode, Better Auth sets the verified flag when a password account signs up or an existing password account signs in successfully. The flag admits the shopper to their account and checkout. It carries no proof of mailbox ownership. Optional GitHub sign-in and the account-linking policy stay independent of this mode. [Demo authentication ADR](adr/0022-sandbox-password-auth.md)

## Transactional email

With email enabled, Better Auth schedules the verification and reset templates in Next.js. The internal order-delivered route verifies HMAC and timestamp, renders the order template, and returns delivery acceptance or failure to its Go caller. Mailpit captures local SMTP delivery. Resend uses the order event key to deduplicate retries during its 24-hour window. The five-minute signature window limits replay. Mailpit can capture repeated deliveries within that window.

Demo authentication disables verification and reset mail and closes the storefront's internal order email route. The sandbox API leaves email dispatch unconfigured. Payment settlement and on-site key reveal continue through the existing checkout and order paths. [Email ADR](adr/0017-transactional-email.md) · [Sandbox settings](deployment.md#demo-authentication-without-email)

## Account and orders

The protected account layout provides Profile, Sessions, Orders, and My keys. Better Auth saves the shopper's display name and manages the session list and revocation. The browser receives session IDs and display metadata. Next.js uses its authenticated server API client for orders and purchased keys.

Session, order, and purchased-key timestamps display in the browser's time zone. The shared `LocalDateTime` component renders a labeled UTC value in the initial HTML and localizes it after hydration. The `time` element retains the original timestamp in its `datetime` attribute. Homepage release dates represent calendar days and display the same date across time zones.

Go resolves the profile from the JWT subject and scopes reads and reveals through the checkout attempt's profile ID. A missing or foreign order returns the same 404. Order details use product, seller, quantity, and price snapshots recorded with the purchase. My keys lists sold inventory assigned to fulfilled orders.

| Transition | Where it happens |
| --- | --- |
| Create → `placed` | The default on the order insert used by the future checkout flow. |
| `placed` → `fulfilled` | The orders feature's `MarkFulfilled` operation after every order line has its purchased quantity in sold keys. |
| `placed` → `cancelled` | The orders feature's `CancelPlaced` operation after the caller releases reservations and confirms no sold keys are attached. |

Fulfilled and cancelled orders are terminal. The future checkout caller wraps each transition and the corresponding inventory updates in one transaction. The internal order-delivered email route can be called after fulfillment commits.

`KeyReveal` sends the key ID to the `revealKey` Server Action when the shopper chooses Reveal key. Go checks the owner and order state, decrypts the sold key, and commits a metadata-only audit entry before returning the code. Each successful request records a new event. Key values are kept in component state while displayed and copied on the shopper's explicit request. [Orders ADR](adr/0018-owner-scoped-orders-and-key-reveal.md)

## Checkout

The signed-in shopper reviews an uncached quote. The checkout start transaction checks the displayed selections and prices, locks available keys with `FOR UPDATE SKIP LOCKED`, and stores a placed order with its prices and an attempt. Go creates the unconfirmed payment intent using the attempt ID as its provider idempotency key and binds the provider ID before the browser can confirm. The reviewed cart stays locked until fulfillment or cancellation.

```mermaid
sequenceDiagram
    participant Browser
    participant Next as Next.js
    participant Go
    participant Stripe
    Browser->>Browser: elements.submit()
    Browser->>Next: startCheckout
    Next->>Go: Verify prices and reserve keys
    Go->>Stripe: Create unconfirmed intent
    Go-->>Browser: Send bound client secret through Next.js
    alt Success
        Browser->>Stripe: confirmPayment
        Stripe->>Go: Signed success webhook
        Go->>Go: Sell reserved keys, fulfill, enqueue email
        Browser->>Next: Read fulfillment and open order details
    else Decline
        Browser->>Stripe: confirmPayment
        Stripe-->>Browser: Card declined
        Stripe->>Go: Signed payment-failed webhook
        Go->>Go: Keep reservation for retry within the original deadline
    else 3DS
        Browser->>Stripe: confirmPayment and complete authentication
        Stripe-->>Browser: Resume inline or return to checkout completion
        Browser->>Next: Poll owner-scoped checkout status
        Stripe->>Go: Signed success webhook
        Go->>Go: Fulfill and enqueue email
    else Abandonment
        Go->>Stripe: Check intent and request cancellation at deadline
        Stripe-->>Go: Cancelled, succeeded, or unresolved
        Go->>Go: Release on cancellation, fulfill on success, retry unresolved
    end
```

A committed event ID acknowledges duplicate delivery without repeating changes. The attempt's terminal state also guards distinct event IDs. The event and its effects share one transaction, so a failed write leaves a delivery retryable. If the webhook reaches Go before the browser returns, the first status read can already show a fulfilled order.

An elapsed 15-minute reservation starts reconciliation. A bound intent that succeeds before cancellation fulfills from the held keys, even after the local deadline. Go releases keys for a bound intent after Stripe confirms cancellation. An unbound attempt can expire after Go rules out client secret exposure. Stale events after release leave the order terminal. A contradictory paid result after release raises a reconciliation alert without taking another shopper's stock. The delivery email links to the order detail, which reveals each key only through the audited owner action. [Checkout ADR](adr/0019-stripe-checkout-and-digital-fulfillment.md)

## Health request paths

| Caller | Path |
| --- | --- |
| Server Component | The panel on `/health` waits for an incoming request. The server-only wrapper calls `GET /v1/healthz` directly on Go using `API_ORIGIN`. Next renders the result in the initial HTML. |
| Client Component | The health button uses the browser wrapper, which builds its base URL from the current origin and `/api`. The typed operation becomes `GET /api/v1/healthz`. The Next catch-all Route Handler dispatches the allowlisted operation with the server wrapper and returns Go’s JSON status. |

The health request uses uncached responses. The proxy responds with `404` for unknown paths, `405` for unsupported writes, `502` when it cannot reach Go, and `504` on an upstream timeout. Add future browser operations explicitly to the versioned Route Handler.

The Compose web container reads `API_ORIGIN=http://api:8080` at runtime. The Go service listens on the Compose network, where its health can be probed from a container. The frontend image can build before Go starts.

See the [OpenAPI and Next.js proxy ADR](adr/0003-openapi-and-next-proxy.md) and the [development guide](development.md).
