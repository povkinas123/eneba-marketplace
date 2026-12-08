# 0016. Better Auth sessions and Go API identity

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

The browser needs email verification, password reset, and a session. Go owns marketplace data and must establish the shopper's identity before selecting a cart or order. Guest selections already live in the browser.

## Decision

Next.js owns Better Auth and its database sessions. Generate the auth tables with the pinned Better Auth CLI and apply them with Goose. Go verifies five-minute EdDSA JWTs against the public JWKS and resolves the verified UUID subject to the marketplace profile. A profile keeps its own ID for cart and order ownership.

After either sign-in method, Next.js submits the guest snapshot to Go. Go combines quantities and records a profile-scoped receipt in the same transaction. The browser clears its snapshot after acknowledgment and shows a fresh quote. [PostgreSQL ownership](0009-postgresql-storage-and-migrations.md#future-authentication) · [Cart decisions](0015-cart-intent-and-live-quotes.md)

## Alternatives

Sharing the session database with a Go session verifier would couple Go to Better Auth's cookie and session formats. A browser-held API token would expose the Go credential to client JavaScript and require browser refresh logic.

## Consequences

Next.js checks the live session before issuing each API credential. Go can verify requests without a per-request call back to Next.js. An issued JWT remains valid until its expiry after session revocation. Protected responses bypass shared caches. [Request flow and threat model](../architecture.md#authentication)
