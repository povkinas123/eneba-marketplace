# Development

## Tools

Install Git, Make, Python **3.9** or newer, and Proto **0.64.2** for host development. Ensure the Proto shims directory is on your `PATH`. Use Docker Engine and the Compose plugin for the container workflow. [Proto release](https://github.com/moonrepo/proto/releases/tag/v0.64.2)

The repository pins Moon **2.6.8**, Node.js **26.14.0 LTS**, pnpm **12.26.0**, Go **1.27.4**, and golangci-lint **2.15.0** in `.prototools`. JavaScript library versions are defined in the workspace catalog. TypeScript **5.9.3** satisfies the OpenAPI generator’s TypeScript 5 peer range, and ESLint **9.39.5** satisfies the Next.js preset’s bundled plugin peers. Proto requires trust for the repository-local linter plugin pin. Review `.prototools`, then trust it and bootstrap the checkout.

```sh
proto trust .prototools
make bootstrap
make dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Next.js listens on port `3000`. Go defaults to `127.0.0.1:8080`. Stop the host servers before starting Compose on the same web port.

## Docker Compose

```sh
make up
docker compose ps
make logs
```

`make up` builds both images and waits for both HTTP health checks. Open the local web app and click **Recheck from browser** to exercise the proxy. The browser sees `/api/v1/healthz` on that origin. To check Go directly from its container, run `docker compose exec -T api wget -qO- http://127.0.0.1:8080/v1/healthz`. Use `make down` to stop the stack. [Local web app](http://127.0.0.1:3000)

| Variable | Local default | Compose value | Purpose |
| --- | --- | --- | --- |
| `API_ADDR` | `127.0.0.1:8080` | `0.0.0.0:8080` | Go’s bind address. |
| `API_ORIGIN` | `http://127.0.0.1:8080` | `http://api:8080` | Next.js server-side Go origin. |

Supply local overrides in the process environment or an ignored Next.js local environment file for web-only settings. Keep secret values in ignored environment files or the deployment secret store. Set `COMPOSE_PROJECT_NAME` and `WEB_PORT` to run a second Compose stack. Point Playwright at its web port with `PLAYWRIGHT_BASE_URL`. Use the same Compose project name with `make down`.

## Checks and contract updates

```sh
make check
```

This runs lint, typecheck, web and Go unit tests, component unit and contrast tests, production builds, the static Storybook build, the generated-file drift check, and documentation checks. See the [complete Make and Moon command table](../AGENTS.md#commands) to run a subset.

Run the Go integration tests with `make test-integration` and Docker running. Testcontainers builds the production API image and starts a disposable container to check its health endpoint over HTTP. The browser suite runs in local Chromium against the production Compose stack. After installing workspace dependencies, install the Playwright browser once and then run the tests.

```sh
pnpm --filter @eneba/e2e exec playwright install chromium
make up
make smoke
```

The browser tests verify that the server status renders with JavaScript disabled, the button calls the same-origin proxy and renders its response, and the proxy responds appropriately to an unknown path and unsupported write. A separate axe test checks for automatically detectable WCAG A and AA violations on the home page. [Test strategy ADR](adr/0005-layered-tests.md)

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

When a Go operation or schema changes, run `make generate`. This exports `packages/api-client/openapi.json` and regenerates `packages/api-client/src/schema.generated.ts`. Review and commit both files with the Go change. `make check-generated` compares the tracked API client and theme artifacts with fresh outputs from a temporary directory.

Run `make docs` to check Markdown lint, formatting, repository links, and the ADR index. Bootstrap installs a Git pre-push hook that repeats the offline link and ADR check against the local working tree. Follow the [CI guide](ci.md) to reproduce an affected CI run.

## Shared components

Run Storybook from the repository root and use its theme toolbar to inspect the same component in light and dark. Open the local web app to verify that its root layout renders Header and Footer and that the home page renders the example ProductCard. [Storybook](http://127.0.0.1:6006) · [Local web app](http://127.0.0.1:3000)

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
- If web reports the API is unavailable, check `API_ORIGIN`, `API_ADDR`, and the Go service logs. For Compose, confirm both services are healthy with `docker compose ps`.
- If generated files drift, run `make generate` for API client outputs or `moon run components:generate-theme` for theme outputs, then review the diff.
