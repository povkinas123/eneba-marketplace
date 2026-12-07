# Development

## Tools

Install Git, Make, and Proto **0.64.2** for host development. Ensure the Proto shims directory is on your `PATH`. Use Docker Engine and the Compose plugin for the container workflow. [Proto release](https://github.com/moonrepo/proto/releases/tag/v0.64.2)

The repository pins Moon **2.6.8**, Node.js **26.14.0 LTS**, pnpm **12.26.0**, and Go **1.27.4** in `.prototools`. JavaScript library versions are defined in the workspace catalog. TypeScript **5.9.3** satisfies the OpenAPI generator’s TypeScript 5 peer range, and ESLint **9.39.5** satisfies the Next.js preset’s bundled plugin peers.

```sh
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

Supply local overrides in the process environment or an ignored Next.js local environment file for web-only settings. Keep secret values in ignored environment files or the deployment secret store.

## Checks and contract updates

```sh
make check
```

This runs lint, typecheck, tests, production builds, and the generated-file drift check. See the [complete Make and Moon command table](../AGENTS.md#commands) to run a subset.

The smoke tests run in local Chromium against the Compose stack. After installing workspace dependencies, install the Playwright browser once and then run the test.

```sh
pnpm --filter @eneba/web exec playwright install chromium
make up
make smoke
```

The tests verify that the server status renders with JavaScript disabled, the button calls the same-origin proxy and renders its response, and the proxy responds appropriately to an unknown path and unsupported write.

To verify web import boundaries, run these probes from `apps/web`. Each must exit with a `boundaries/dependencies` error.

```sh
printf '%s\n' "import '@/features/home/health-button'" | pnpm exec eslint --stdin --stdin-filename src/features/search/probe.ts
printf '%s\n' "import '../home/health-button'" | pnpm exec eslint --stdin --stdin-filename src/features/search/probe.ts
```

When a Go operation or schema changes, run `make generate`. This exports `packages/api-client/openapi.json` and regenerates `packages/api-client/src/schema.generated.ts`. Review and commit both files with the Go change. `make check-generated` writes to a temporary directory and compares both files against fresh outputs.

## Troubleshooting

- If port 3000 is occupied, stop the host Next.js process or the existing Compose stack before starting the other workflow.
- If web reports the API is unavailable, check `API_ORIGIN`, `API_ADDR`, and the Go service logs. For Compose, confirm both services are healthy with `docker compose ps`.
- If a generated-file check fails, run `make generate` and review the resulting source and contract diff.
