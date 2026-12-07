# Architecture

The browser sends application requests to Next.js. The Next.js server renders pages and handles same-origin API requests. Go owns the HTTP contract, feature logic, and operation registration. In Compose, only the web service publishes a host port.

## Feature ownership

Both apps reserve `home`, `catalog`, `search`, `cart`, `checkout`, `orders`, `account`, and `auth`.

| App | Feature code | Composition and shared code |
| --- | --- | --- |
| Next.js | `apps/web/src/features/<feature>` | `src/app` composes pages and routes. `src/lib` holds shared infrastructure such as API wrappers. |
| Go | `apps/api/internal/features/<feature>` | `cmd/api` starts the process. `internal/httpapi` sets up Huma, registers routes, and holds the operational health endpoint. |

Features can import their own code and shared infrastructure. Compose work spanning multiple features in route or HTTP composition code. Keep shared infrastructure independent of individual features. The shared ESLint flat config resolves aliases and relative imports and enforces the web boundaries. Go uses golangci-lint's depguard to block sibling feature packages, including stores and database packages. An architecture test also checks sibling imports and shared dependency direction. [Shared lint and formatting ADR](adr/0004-shared-lint-and-formatting.md)

## HTTP contract

Huma registers `GET /v1/healthz` on chi. The operation returns `200` with `{"status":"ok"}`. The API’s `openapi` subcommand uses the same registration as the HTTP server. The resulting `packages/api-client/openapi.json` generates `src/schema.generated.ts` with `openapi-typescript`. The package exports `createApiClient`, which uses those types with `openapi-fetch`.

## Health request paths

| Caller | Path |
| --- | --- |
| Server Component | The home health panel waits for an incoming request. The server-only wrapper calls `GET /v1/healthz` directly on Go using `API_ORIGIN`. Next renders the result in the initial HTML. |
| Client Component | The health button uses the browser wrapper, which builds its base URL from the current origin and `/api`. The typed operation becomes `GET /api/v1/healthz`. The Next catch-all Route Handler dispatches the allowlisted operation with the server wrapper and returns Go’s JSON status. |

The health request uses uncached responses. The proxy responds with `404` for unknown paths, `405` for unsupported writes, `502` when it cannot reach Go, and `504` on an upstream timeout. Add future browser operations explicitly to the versioned Route Handler.

The Compose web container reads `API_ORIGIN=http://api:8080` at runtime. The Go service listens on the Compose network, where its health can be probed from a container. The frontend image can build before Go starts.

See the [OpenAPI and Next.js proxy ADR](adr/0003-openapi-and-next-proxy.md) and the [development guide](development.md).
