# 0021. Independent Vercel frontend and API projects

- **Status** Proposed
- **Date** 2026-12-09
- **Supersedes** [0020. Free-tier deployment with green-CI release gates](0020-free-tier-deployment.md)

## Context

The public sandbox needs a canonical storefront, the Go checkout API, and regular reconciliation of durable work. The existing storefront already uses Vercel Hobby. Moving the API off Render should preserve the existing Neon database, Stripe sandbox, and checkout contract. Hosting must remain suitable for a personal, non-commercial demo.

## Decision

Use independent Vercel Hobby projects for the existing Next.js storefront and a Go API packaged with the Container preset. Keep the Neon TLS pooler for both runtimes. Apply Goose migrations once per release from a trusted checkout over the direct connection. Preserve the existing catalog and inventory encryption key.

The API runs in scheduled mode. A static Vercel Schedule makes an authenticated POST to `/internal/maintenance` every 15 minutes. The handler performs a bounded pass over due checkout reconciliation, delivery notifications when configured, and bestseller refresh. Stripe continues to send its signed sandbox events directly to Go and settle payments immediately. Local Compose and the original Render release continue to support persistent workers.

Release the same committed revision to the API and frontend only after its `main` push passes CI. An operator uses authenticated Git-backed Vercel deployments, verifies both production revisions, and runs the read-only browser smoke suite. Repository Git auto-deploy remains disabled on both projects. The Render-based workflows stay gated off during normal operation and are retained for the original topology. Catalog previews still use the public read path through a server-only API origin.

Use the canonical storefront origin for JWT issuer and JWKS, auth links, and optional signed email callbacks. Resend requires a verified sending domain for general delivery. A demo without one can use a dedicated pre-verified shopper and on-site order access.

## Alternatives

- Keep Render Free for Go. It preserves the persistent worker loop while the instance is awake, but it retains Render as a production dependency.
- Use Vercel Daemons to keep Go workers running. Continuous execution adds a standing resource requirement beyond this request-driven demo.
- Combine the web and API in a single Vercel Services deployment. That changes the existing storefront project and couples their release configuration.

## Consequences

The Hobby schedule's 15-minute jitter can leave approximately 30 minutes between successful dispatches. Respect the reservation deadline in checkout state and allow cleanup, email, and leaderboard refresh to lag. A missed run or backlog can extend the delay. Webhook settlement and key reveal remain independent of email delivery and the next maintenance pass.

Deploy compatible database changes first and keep them applied when rolling back paired application deployments. Verify the canonical aliases and active Stripe destination during cutover and rollback. The Container runtime and Vercel Schedules are beta products with platform limits. [Deployment runbook](../deployment.md) · [Schedules limits](https://vercel.com/docs/schedules/limits)
