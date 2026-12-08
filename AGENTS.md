# Monorepo agent guide

Start each session in plan mode. Read this guide and the applicable nested guide before editing [web](apps/web/AGENTS.md), [API](apps/api/AGENTS.md), or [components](packages/components/AGENTS.md). At handoff, create the ignored `.session-logs/` directory and export the conversation using the client’s native export feature. Review and redact the log locally, then include its path in the handoff. In Codex CLI, export after the turn completes with `/export .session-logs/<session>.md`. In Claude Code, use `/export .session-logs/<session>.txt`. [Codex export](https://learn.chatgpt.com/docs/developer-commands#export-a-conversation-with-export) · [Claude Code export](https://code.claude.com/docs/en/commands)

## Commands

Run Make and Moon commands from the repository root.

| Make command | Moon command | When to run |
| --- | --- | --- |
| `make bootstrap` | — | Install pinned tools and frozen dependencies and sync Git hooks on a fresh checkout. |
| `make dev` | `moon run web:dev api:dev` | Prepare local Postgres when `DATABASE_URL` is unset, then run both apps on the host. |
| `make up` | — | Rebuild and start Compose, then wait for healthy services. |
| `make down` | — | Stop and remove the local Compose services. |
| `make logs` | — | Follow Compose service logs while diagnosing local failures. |
| `make migrate` | — | Apply embedded Goose migrations to the current Compose project's Postgres. |
| `make seed` | — | Load the committed catalog snapshot into migrated local Postgres. |
| `make db-reset` | — | Recreate the current Compose project's Postgres data volume and apply migrations. |
| `make lint` | `moon run :lint repo:format-check` | Check TypeScript and Go source, formatting, and feature boundaries. |
| `make typecheck` | `moon run :typecheck` | Generate Next.js route types and typecheck the web, API client, and browser suite. |
| `make test` | `moon run web:test api:test components:test` | Run web, API, and component theme tests. |
| `make test-integration` | `moon run api:test-integration api:migrations-check` | Run Go Testcontainers integration tests and the migration round trip. |
| `make migrations-check` | `moon run api:migrations-check` | Apply, roll back, and reapply the migrations in a disposable Postgres container. |
| `make build` | `moon run web:build api:build components:build` | Verify both production apps and build Storybook. |
| `make generate` | `moon run api-client:generate` | Refresh the OpenAPI contract and TypeScript types after a Go API change. This runs `api:openapi` first. |
| `make generate-sqlc` | — | Regenerate feature-local Go query code after changing migrations or SQL queries. |
| — | `moon run components:generate-theme` | Regenerate the shared CSS and TypeScript theme tokens. |
| — | `moon run components:storybook-a11y` | Run component stories and axe in light and dark Chromium. |
| — | `moon run api:openapi` | Export just the OpenAPI JSON when inspecting the Go contract. |
| `make check-generated` | `moon run repo:codegen-fresh` | Diff the generated API, theme, and sqlc files against fresh output. |
| `make docs` | `moon run repo:docs-lint repo:docs-format repo:docs-check repo:docs-test` | Check Markdown style, formatting, local links, and ADRs, and run the checker’s unit tests. |
| `make check` | — | Run lint, typecheck, unit tests, builds, the generated-file check, and docs checks before marking a PR ready. |
| `make smoke` | `moon run web:smoke` | Run the Playwright Chromium and axe suite against the healthy Compose stack after `make up`. |

Moon targets listed together can also run individually when working on one project. Use the root Make targets for the full check before review.

## Branches and definition of done

1. Use one branch and one PR per feature. Start from the latest `main` and name the branch `feat/<NN>-<slug>`, for example `feat/02-catalog`.
2. Open a draft PR early. Describe the outcome, scope, and how to verify it.
3. Before marking the PR ready, pass `make check` and the change-specific checks below. Include their results and update the applicable docs, ADRs, and generated files in the same PR. GitHub requires the [CI `result` check](docs/ci.md#protect-main) for merge.
4. A feature is done when acceptance criteria and applicable tests pass, schema artifacts are current, docs reflect the change, review is approved, and the PR is squash-merged. Delete the merged branch.

## Architecture

- Organize each app into `home`, `catalog`, `search`, `cart`, `checkout`, `orders`, `account`, and `auth`. Features own their behavior and can depend on their own files and shared code. Have route or HTTP composition code connect features. Keep shared code independent of individual features.
- Use strict TypeScript and the App Router in web. Browser requests target same-origin Next.js routes. Server Components and API Route Handlers call Go through the server wrapper and one OpenAPI-typed client factory. The browser wrapper uses that factory with the Next.js proxy base. Keep Go’s origin private.
- Put Go HTTP paths, input and response types, and registration in the Huma contract. Keep HTTP composition separate from the business features. Update a proxy operation through explicit typed dispatch.

## Checks and documentation by change

| Change | Required verification | Document to update when behavior or workflow changes |
| --- | --- | --- |
| Web UI or feature behavior | Lint, typecheck, and relevant interaction tests. Run `make smoke` for the home health interaction or proxy path. | [Architecture](docs/architecture.md) for feature ownership, import boundaries, or request flow. |
| Go behavior | Relevant Go package tests. Use `httptest` when HTTP behavior changes and `make test-integration` when changing live service integration. | [Architecture](docs/architecture.md) for Go package responsibilities or transport changes. |
| HTTP contract or client | Run `make generate` and `make check-generated`, then exercise both call paths with `make up` and `make smoke`. | [Architecture](docs/architecture.md) for request flow or contract ownership and [development](docs/development.md) for regeneration steps. |
| Tooling, local setup, or Docker | Run a clean bootstrap or Compose build and smoke test, according to what changed. | [Development](docs/development.md) for versions, environment, commands, and setup. |
| Contribution workflow or documentation | Run `make docs` and verify affected command examples against the implementation. | [Contributing](CONTRIBUTING.md) and this guide for changes to branch, review, or check requirements. |

## Architecture decisions

Write an ADR for long-lived decisions that change tooling, feature boundaries, transport, or another architectural convention. Start from the [template](docs/adr/template.md) and use the next four-digit number with a short descriptive slug. Include the status, date, context, decision, alternatives, and consequences. Add the file and its [index](docs/adr/README.md) row in the same PR as the change. To replace an accepted decision, create a new ADR that names the prior number and update the index to show the superseding link. Preserve the earlier ADR as the original decision record.

## Generated files and secrets

Change Go operation registration or types, then run `make generate` to update `packages/api-client/openapi.json` and `packages/api-client/src/schema.generated.ts`. Review and commit their diffs with the source change. Use pnpm and Go to update their lockfiles or checksums. Treat framework outputs, dependency directories, and test reports as local artifacts.

Supply secrets through local ignored environment files or the deployment secret store. Keep them out of source, client bundles, Docker build inputs, logs, PRs, and exported chats. Keep `API_ORIGIN` server-side.
