# Development

## Tools

Install Git, Make, Python **3.9** or newer, and Proto **0.64.2** for host development. Ensure the Proto shims directory is on your `PATH`. Install Docker Engine and the Compose plugin for the local database and the container workflow. [Proto release](https://github.com/moonrepo/proto/releases/tag/v0.64.2)

The repository pins Moon **2.6.8**, Node.js **26.14.0 LTS**, pnpm **12.26.0**, Go **1.27.4**, and golangci-lint **2.15.0** in `.prototools`. JavaScript library versions are defined in the workspace catalog. TypeScript **5.9.3** satisfies the OpenAPI generator’s TypeScript 5 peer range, and ESLint **9.39.5** satisfies the Next.js preset’s bundled plugin peers. Proto requires trust for the repository-local linter plugin pin. Review `.prototools`, then trust it and bootstrap the checkout.

```sh
proto trust .prototools
make bootstrap
make dev
```

`make dev` starts the local PostgreSQL service, applies migrations, and runs both app servers on the host. Next.js listens on port `3000` and Go defaults to `127.0.0.1:8080`. If you supply `DATABASE_URL`, `make dev` uses that database and leaves provisioning and migration to you. Stop the host servers before starting Compose on the same web port. [Local web app](http://127.0.0.1:3000)

## Docker Compose

```sh
make up
docker compose ps
make logs
```

`make up` builds both application images, starts PostgreSQL, runs the one-shot Goose migration service, and waits for both HTTP health checks. Run `make seed` to populate the homepage. Open `/health` and click **Recheck from browser** to exercise the same-origin `/api/v1/healthz` proxy. To check Go directly from its container, run `docker compose exec -T api wget -qO- http://127.0.0.1:8080/v1/healthz`. Use `make down` to stop the stack and retain the database volume. [Local web app](http://127.0.0.1:3000)

| Variable | Local default | Compose value | Purpose |
| --- | --- | --- | --- |
| `API_ADDR` | `127.0.0.1:8080` | `0.0.0.0:8080` | Go’s bind address. |
| `API_ORIGIN` | `http://127.0.0.1:8080` | `http://api:8080` | Next.js server-side Go origin. |
| `SITE_ORIGIN` | `http://127.0.0.1:3000` | Loopback URL with the configured `WEB_PORT` | Public origin for product canonical, Open Graph, and JSON-LD URLs. |
| `DATABASE_URL` | Local `eneba` database on `127.0.0.1` | Local `eneba` database on `postgres:5432` | Server-side PostgreSQL connection for the API and migration runner. |
| `POSTGRES_PORT` | `5432` | `5432` | Host loopback port for PostgreSQL and the default host Go connection. |

Supply local overrides in the process environment or an ignored Next.js local environment file for web-only settings. Keep secret values in ignored environment files or the deployment secret store. Set `COMPOSE_PROJECT_NAME`, `WEB_PORT`, and `POSTGRES_PORT` to run a second Compose stack. Point Playwright at its web port with `PLAYWRIGHT_BASE_URL`. Use the same Compose project name with `make down`.

### Authentication and email

`make dev` starts Mailpit for the host app. `make up` starts it with the Compose stack. Open the inbox on port 8025 and use port 1025 for host SMTP. For a second stack, set `MAILPIT_WEB_PORT` and `MAILPIT_SMTP_PORT` along with the web and Postgres ports. Use the same values for `make seed` and `make smoke`. [Mailpit inbox](http://127.0.0.1:8025)

`make dev` and `make up` generate and reuse two separate secrets in the ignored `.env.auth.local` file. Deployments inject `BETTER_AUTH_SECRET` into Next.js. Deployments with email delivery also inject `EMAIL_HMAC_SECRET` into both services. Keep the Better Auth secret stable across restarts so sessions and stored signing keys remain usable.

| Variable | Purpose |
| --- | --- |
| `SITE_ORIGIN` | Public origin for Better Auth, Go's JWT issuer, and email links. |
| `AUTH_CLIENT_IP_HEADER` | Optional client IP header overwritten by the trusted ingress. Direct local access shares per-route limits. |
| `AUTH_JWKS_URL` | Go's JWKS URL. Compose uses `http://web:3000/api/auth/jwks`. |
| `WEB_INTERNAL_ORIGIN` | Next.js origin used by the Go email caller. |
| `EMAIL_PROVIDER` | `smtp` locally and `resend` for deployed email. |
| `EMAIL_FROM` | Sender address. Resend needs a verified domain. |
| `SMTP_HOST`, `SMTP_PORT` | Mailpit SMTP connection for local email. |
| `RESEND_API_KEY` | Deployment secret for Resend. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Optional GitHub OAuth credentials. Register `/api/auth/callback/github` at the public origin. |
| `MAILPIT_BASE_URL` | Host Mailpit URL used by Playwright. |

### Generate auth schema changes

Run the pinned Better Auth CLI against a disposable Postgres database at the preceding Goose migration. For the initial auth schema, use migration `00006`. Point `DATABASE_URL` at that database and run from the repository root.

```sh
proto run pnpm -- --filter @eneba/web exec auth generate \
  --config scripts/auth-schema.ts --output /tmp/eneba-auth.sql --yes
```

Review the generated SQL, add it to a new Goose migration with the rollback, and run `make migrations-check`. Regenerate and verify the SQL and API bindings after query or contract changes.

## Database commands

The local database uses the digest-pinned PostgreSQL 18.7 image and disposable development credentials. When it initializes a fresh volume, the image runs `infra/postgres/init.sql` to install `pg_trgm`, `unaccent`, and `citext`. Goose applies the application schema after initialization.

```sh
make migrate
make seed
make migrations-check
```

`make migrate` starts the Compose database, builds the API image, and applies pending migrations using the same binary as `make up`. Repeating it on a current database succeeds. `make migrations-check` runs Goose up, down to version zero, and up again on a disposable Testcontainers database.

`make db-reset` deletes all data in the selected Compose project's PostgreSQL volume. It stops the project's services, recreates the volume, and leaves PostgreSQL running with migrations applied. Start the apps again with `make up` or `make dev`. Stop any host app using the database before resetting it.

When using your own `DATABASE_URL`, provision the three extensions on that database and apply migrations before starting the API.

### Catalog snapshot

`make seed` loads the committed versioned EUR catalog into migrated local PostgreSQL. It accepts a loopback address, localhost, or a Unix socket. Repeat seeding to apply data changes while retaining catalog IDs, existing inventory reservations, and the homepage layout. The seed retains snapshot MSRP and adds synthetic release dates for demo games. The homepage shows available catalog games until orders qualify for the next bestseller refresh. To use a different local file, run the Go command with `--snapshot PATH`.

Regenerate the deterministic synthetic snapshot from the repository root.

```sh
proto run go -- -C apps/api run ./cmd/scraper --source synthetic
```

With documented Eneba permission covering collection, storage, and repository redistribution, run the HTML capture explicitly.

```sh
proto run go -- -C apps/api run ./cmd/scraper --source eneba --authorized-live
```

Pass a new ignored path with `--cache-dir` to start a fresh capture. Reuse the same directory to resume and keep the first request's timestamp. The scraper checks robots rules on every run, keeps normalized cache records and its checkpoint locally, and replaces the snapshot only after all quotas pass. After an access challenge, resolve site access before trying again. [Catalog snapshot ADR](adr/0010-local-catalog-snapshot.md)

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/postgres/init.sql
proto run go -- -C apps/api run ./cmd/api migrate up
```

### Account fixtures

Start the local stack with `make up`, then sign up and verify a local account using Mailpit. Load synthetic orders for that account in the migrated local PostgreSQL database.

```sh
make seed-account ACCOUNT_FIXTURE_EMAIL=shopper@example.test
```

Open Orders from the account navigation. The fixtures include placed, fulfilled, and cancelled orders. The fulfilled order has two synthetic keys for the reveal and copy flow. The fixture command targets the selected verified account, reuses deterministic IDs, and leaves regular catalog seeding separate.

The local startup and fixture commands share the ignored `.env.orders.local` encryption key file. For deployment, supply `ORDER_KEYS_SECRET` to Go from the secret store. Retain the same key while stored ciphertext uses it. [Account architecture](architecture.md#account-and-orders)

### Checkout and Stripe

The local Compose stack uses the fake payment provider by default. Run `make up` and `make seed`, then use a verified local account to add an item, open Checkout, and select the payment button marked **(test)**. The button shows the current order total. The completion page links to the order and its keys. Mailpit captures the order-delivered message. The seed uses the same local `ORDER_KEYS_SECRET` as Go and upgrades available inventory from previous catalog seeds. It preserves keys that are reserved or sold.

For real Stripe sandbox testing, export `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` from your ignored local configuration. Use a separate Compose project and database from the fake flow. The helper starts the optional Stripe CLI listener and obtains the signing secret for Go.

```sh
./scripts/with-stripe-test.sh make up
make seed
```

Use a Stripe test card to pay in the Payment Element. Configure deployed ingress access logs to omit the query string on `/checkout/complete`, where Stripe can append a client secret before the app redirects to a clean URL. GitHub's manual Stripe checkout workflow uses the corresponding sandbox credentials. The required browser suite exercises the fake provider and needs no Stripe account. [Stripe test cards](https://docs.stripe.com/testing) · [Checkout architecture](architecture.md#checkout)

## Hosted sandbox demo

Follow the [deployment runbook](deployment.md) for the Vercel project settings, release, and rollback. Apply production migrations over the direct Neon connection before releasing. `make seed-production` is an explicit operator command for an empty demo database. Use the direct connection and the same inventory encryption secret as the hosted API. The [password-only demo mode](deployment.md#demo-authentication-without-email) is a storefront deployment option. Ordinary local development uses Mailpit to exercise email verification and reset links.

Run the dedicated anonymous smoke suite against any seeded stack by setting `PLAYWRIGHT_BASE_URL` to its web origin and running:

```sh
proto run pnpm -- --filter @eneba/e2e exec playwright test tests/production.spec.ts --grep @smoke
```

## Checks and contract updates

```sh
make check
```

This runs lint, typecheck, web and Go unit tests, component unit and contrast tests, production builds, the static Storybook build, the generated-file drift check, and documentation checks. See the [complete Make and Moon command table](../AGENTS.md#commands) to run a subset.

Run `make test-integration` with Docker running for the Go container suite, including the migration round trip. Testcontainers verifies catalog and homepage queries against migrated PostgreSQL and builds the production API image to check its health endpoint over HTTP with a database attached.

### Catalog query plans

Rerun `make seed` after migrating a previously seeded development database to fill catalog type, region, and genre memberships. The migration keeps existing product IDs and listing fields.

Seed the migrated database with `make seed` and run `ANALYZE` on `catalog.products`, `catalog.offers`, `catalog.keys`, and the two membership tables. Prepare the statements in the generated catalog `store.sql.go`. Use `EXPLAIN (ANALYZE, BUFFERS) EXECUTE` with `plan_cache_mode` set locally to `force_custom_plan` and then `force_generic_plan`. The listing parameters in order are platform, type, region, genre, minimum cents, maximum cents, sort, offset, limit, and nullable search text. The facets statement takes nullable search text followed by the six filters.

The measurements below are from PostgreSQL 18.7 on the 400-product seed and a rollback-only fixture with 20,000 additional games, two stocked offers per game, and 99% of added games on Steam. About 1.4% of added games were in Europe and 9% had the Adventure genre. The page size was 24. Price probes are the total loops on the active-offer index node.

| Request | Rows returned | Seed price probes, custom / generic | Skewed price probes, custom / generic | Observed custom plan |
| --- | --- | --- | --- | --- |
| Name A to Z | 24 | 24 / 400 | 24 / 20,400 | Ordered active name index with one lateral price probe per returned row |
| Newest | 24 | 24 / 400 | 24 / 20,400 | Ordered active creation index with one lateral price probe per returned row |
| Nintendo + Game | 24 | 24 / 80 | 24 / 280 | Ordered name index with platform and type checks before price lookup |
| Europe + Adventure | 24 | 24 / 28 | 24 / 53 | Ordered name index with membership checks. The larger fixture used reverse membership bitmap scans. |
| €5–€15, price descending | 24 | 400 / 400 | 20,400 / 20,400 | Product scan, lateral active-offer lookup, price predicate, and bounded sort |
| Steam + Game + Europe + Adventure + €5–€15 facets | 14 including summary | 400 / 400 | 20,400 / 20,400 | One materialized candidate scan with lateral prices, then facet joins and aggregates |

The larger custom Name A to Z plan hit 185 buffers versus 143,125 for the generic plan. The ordered custom plan finished in about 0.14 ms versus 122 ms for the generic plan on this run. The listing transaction selects a custom plan locally. The platform and type index is available for selective plans that benefit from narrowing before sorting. The measured first page favored scanning the name index in order. The offer lookup used the existing active-price index. Its stock check used the partial available-key index on the seed and the offer-key index on the larger fixture.

The facets query still performs one price probe per active product because exact self-excluding counts need broader candidates. On this run it took roughly 1 ms on the seed and 0.3 seconds on the larger fixture. The store throttles draft requests and cancels superseded requests. The measurement distinguishes exact facet work from fetching a limited sorted page.

### Search query plans

The listing parameters in the generated catalog `store.sql.go` append nullable search text at position 10. The facets query takes nullable search text first, followed by platform, type, region, genre, minimum cents, and maximum cents. A null search term selects the store's unscoped catalog.

`catalog.normalize_search_text` lowercases titles, aliases, and queries, replaces runs of punctuation and whitespace with spaces, and trims the result. PostgreSQL maintains the generated `search_text` when `name` or `search_aliases` changes. Type and offer metadata continue to determine how the product appears in the listing. Only integration fixtures provide the commercial example titles and aliases. [Ranking matrix](../apps/api/integration/search_test.go)

The ranking function receives a normalized query and document. It computes this score.

```sql
0.50 * (document ILIKE term || '%')::integer
+ 0.40 * word_similarity(term, document)
+ 0.10 * ts_rank(
    to_tsvector('simple', document),
    plainto_tsquery('simple', term),
    32
)
```

Search transactions set `pg_trgm.word_similarity_threshold` to `0.40` locally before retrieving candidates. Two-character queries use prefix matching. Longer queries also admit the GIN-backed word-similarity operator. Ranking breaks ties by slug. A correction requires a best raw similarity of at least `0.60` and no prefix or full-text hit in the unfiltered candidates.

To inspect the plans, prepare the generated `SuggestProducts` and `ListStoreProducts` statements. Run `EXPLAIN (ANALYZE, BUFFERS)` in a transaction with the word similarity threshold and custom plan mode set locally. Suggestion parameters are limit and term. Use `NULL` for the listing search term when measuring the store. Run `ANALYZE` before measuring.

| Request | 400 seeded products | 20,400 products |
| --- | --- | --- |
| Suggestions for `orbit workshp standard` | Sequential scan, 6 rows, 11 buffer hits | Bitmap OR on the trigram index, 6 rows, 100 buffer hits |
| Suggestions for `or` | Sequential scan, 6 rows, 8 buffer hits | Trigram bitmap index scan, 6 rows, 13 buffer hits |
| Results for `orbit workshp standard` | Sequential candidate scan, 34 price probes, 146 buffer hits | Sequential candidate scan, 34 price probes, 520 buffer hits |
| First unfiltered store page, Name A to Z | Active name index, 24 price probes | Active name index, 24 price probes |

The larger measurement added 20,000 benchmark products with an active stocked offer each in a transaction that was rolled back. The tested full results query on that fixture took about 58 ms before the separate facet calculation. The selective suggestion took about 0.5 ms. PostgreSQL selected the access paths.

### Homepage and store smoke tests

Run Chromium against a freshly migrated, seeded Compose stack dedicated to testing. For a second stack, use the same `COMPOSE_PROJECT_NAME`, `POSTGRES_PORT`, and `WEB_PORT` when starting it, seeding it, and running tests. Set `PLAYWRIGHT_BASE_URL` to its web origin.

```sh
pnpm --filter @eneba/e2e exec playwright install chromium
make up
make seed
make smoke
```

The homepage test reads the database layout, commits a reorder and disable, and verifies the new page order on reload. It restores the edited rows when it finishes. Store tests verify that filters, sort, and page survive reload and that dragging a price thumb previews facet counts before committing a new page. Search tests cover the header typo-to-product flow, cancellation, and filtered corrections. Product tests add different offers from homepage Deals and typo search results, exercise the gallery, and check canonical metadata, structured data, and HTTP 404. Cart tests check quantity changes, live pricing, reload, removal, and the badge. Axe checks desktop and mobile layouts, including the cart, open filter drawer, and suggestions. The browser suite also verifies the server status and same-origin proxy on `/health`. [Test strategy ADR](adr/0005-layered-tests.md)

### Cart verification

Open Orbit Workshop from the seeded catalog, add Demo Seller A, and open the cart from the header. The unit price is €5.99. Use the quantity stepper to reach two and check for a €11.98 subtotal. Reload to verify persistence, then remove the line. Check that the summary shows only fillable offers and links to the affected item when a stock limit blocks checkout. Guest selections use the browser's `eneba:cart` record. Quotes go through the Next.js Server Action to Go. The Go integration suite exercises authenticated storage using injected test principals. [Cart architecture](architecture.md#cart)

### Product revalidation and artwork

To check on-demand ISR, request an unvisited seeded product in an isolated Compose stack twice and inspect both `X-Nextjs-Cache` headers. The first request generates the HTML and the second uses it. In that stack, temporarily change the price of the cheapest offer for the same product. After the 60-second route and offer interval, request the page again to trigger regeneration. Check a subsequent response for the updated featured price and `AggregateOffer`, then restore the offer.

The Orbit Workshop gallery was generated from text prompts with ImageGen in generation mode, then encoded as 1200 × 675 WebP images. [Cover](../apps/web/public/seed/products/orbit-workshop/cover.webp) · [Workshop](../apps/web/public/seed/products/orbit-workshop/workshop.webp)

#### Artwork prompts

- Use case: stylized-concept. Asset type: original landscape cover artwork for the fictional game Orbit Workshop, displayed in a digital product gallery. An orbital repair workshop with an angular steel hangar, small worklights and a docking arm hangs above the curved edge of a blue planet. Cinematic realistic 3D game environment art, midnight navy, slate metal, cool turquoise accents and warm amber windows. Frame the station near the center with enough context to read at thumbnail scale, landscape 16:9. No people, text, interface, logos, or watermark.
- Use case: stylized-concept. Asset type: original landscape gameplay environment artwork for the fictional game Orbit Workshop, displayed as image two in a product gallery. A compact steel workbench inside an orbital repair workshop holds neat repair tools and a partly disassembled mechanical component. Through a broad porthole, a blue planet curves below. Cinematic realistic 3D game environment art, midnight navy, slate metal, cool turquoise indicators and warm amber work lights. Center the workbench with enough context to read at thumbnail scale, landscape 16:9. No people, text, interface, logos, or watermark.

### Feature boundaries and generated files

To verify web import boundaries, run these probes from `apps/web`. Each ESLint invocation should exit with a `boundaries/dependencies` error.

```sh
pnpm exec next typegen
probe=$(mktemp -d src/features/search/lint-probe-XXXXXX)
printf '%s\n' "import '@/features/home/health-button'" > "$probe/probe.ts"
pnpm exec eslint "$probe/probe.ts"
printf '%s\n' "import '../../home/health-button'" > "$probe/probe.ts"
pnpm exec eslint "$probe/probe.ts"
rm "$probe/probe.ts"
rmdir "$probe"
```

When a Go HTTP operation or response schema changes, run `make generate`. This exports `packages/api-client/openapi.json` and regenerates `packages/api-client/src/schema.generated.ts`. Review and commit both files with the Go change.

After changing a database migration or feature query, run `make generate-sqlc` with the pinned sqlc 1.31.1 generator. Commit the generated Go files with their SQL changes. `make check-generated` checks sqlc output alongside the API client and theme artifacts.

Run `make docs` to check Markdown lint, formatting, repository links, and the ADR index. Bootstrap installs a Git pre-push hook that repeats the offline link and ADR check against the local working tree. Follow the [CI guide](ci.md) to reproduce an affected CI run.

## Shared components

Run Storybook from the repository root and use its theme toolbar to inspect the same component in light and dark. Open the seeded local web app to verify that its storefront layout renders Header and Footer and that Deals and New Releases render ProductCard. [Storybook](http://127.0.0.1:6006) · [Local web app](http://127.0.0.1:3000)

```sh
moon run components:storybook
```

Run the contrast assertions separately or run the Storybook accessibility suite. The suite uses axe in headless Chromium and runs each story in light and dark. Install Chromium once if the browser smoke suite has not already installed it.

```sh
pnpm --filter @eneba/e2e exec playwright install chromium
moon run components:test
moon run components:storybook-a11y
```

When theme values change, edit `packages/components/theme.json` and regenerate. The portable Node script `packages/components/scripts/gen-theme.mjs` updates `packages/components/src/theme.css` and `packages/components/src/theme-tokens.ts`. Review and commit both artifacts with the source change. [Component package guide](../packages/components/AGENTS.md) · [Eneba design reference](design/eneba-reference.md)

```sh
moon run components:generate-theme
make check-generated
```

## Troubleshooting

- If port 3000 is occupied, stop the host Next.js process or the existing Compose stack before starting the other workflow.
- If web reports the API is unavailable, check `API_ORIGIN`, `API_ADDR`, and the Go service logs. For Compose, run `docker compose ps --all` and check that PostgreSQL is healthy and `migrate` exited successfully.
- If generated files drift, use `make generate` for API client outputs, `make generate-sqlc` for database code, or `moon run components:generate-theme` for theme outputs. Review the diff before committing.
