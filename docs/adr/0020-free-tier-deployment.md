# 0020. Free-tier deployment with green-CI release gates

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

The public marketplace demo needs a canonical web origin, a Go process for checkout reconciliation, and persistent PostgreSQL. It uses synthetic inventory and Stripe sandbox payments. The repository already checks the web and API together on `main`.

## Decision

Host Next.js on Vercel Hobby, the Go Docker service on Render Free, and PostgreSQL on Neon Free. Both applications use the TLS pooler for runtime traffic. Goose takes its existing session lock over the direct connection at API startup. An operator seeds the synthetic catalog once over the direct connection using the API's stock encryption key.

GitHub Actions releases the successful `main` CI revision. It requests that exact commit on Render, verifies the active API revision, then deploys and verifies the same revision on Vercel before running read-only production smoke tests. Trusted same-repository PRs receive catalog previews after CI. Preview deployments have only the public catalog API origin.

Use the canonical Vercel origin for JWT issuer and keys, signup and reset links, and the signed email callback. Stripe sends sandbox events directly to Render. Resend sends transactional email from the verified sender domain.

## Alternatives

- Provider push-based deploys simplify setup and can start the two services at different revisions while CI is still running.
- A full preview stack supports sign-in and checkout on every PR and requires its own database, API service, and integration credentials.
- Paid always-on hosting reduces cold starts and runs reconciliation continuously. It carries a recurring cost for this demo.

## Consequences

Deploy API schema changes compatibly with the previous web release so the services can update in order. Preserve the migrated database when rolling back application releases and verify that the chosen revisions are compatible with its schema.

Render may sleep outside the optional weekday wake-up window. The reservation and delivery workers resume on startup and process durable work. Render, Neon, and GitHub usage limits apply to warming, worker queries, and release checks. The demo has no always-on service guarantee.

Project owners provision providers, scope secrets in their dashboards, and verify one sandbox purchase after setup.
