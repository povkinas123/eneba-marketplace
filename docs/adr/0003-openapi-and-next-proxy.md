# 0003. Go OpenAPI contract and Next.js proxy

- **Status** Accepted
- **Date** 2026-12-07

## Context

The web app needs access to a Go API from Server Components and browser interactions. Both callers need the same request and response types. The browser needs a single application origin.

## Decision

Generate OpenAPI from the registered Huma routes and TypeScript types from that specification. Use one `openapi-fetch` client factory. Server Components use the Go origin through a server-only wrapper. Client Components call same-origin Next.js API routes through the browser wrapper, and those routes dispatch known operations through the server wrapper.

## Alternatives

A handwritten contract in both languages would require manual synchronization. Direct Go calls from the browser would require exposing the API and configuring cross-origin access. A generic proxy would broaden the set of publicly reachable paths.

## Consequences

An API contract change includes regeneration and verification. Browser-facing operations get explicit typed route dispatch. Go stays on the private Compose network, and Next.js owns the public HTTP boundary.
