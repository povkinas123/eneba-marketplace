# 0005. Layered tests with real containers

- **Status** Accepted
- **Date** 2026-12-07

## Context

The monorepo serves pages in Next.js and operations in Go. Unit tests can verify behavior within each app, while live dependencies and the browser need separate verification.

## Decision

Use Vitest for web unit tests and Go’s `testing` package for API unit and `httptest` cases. Put Docker integration tests in a build-tagged Go package and use testcontainers-go to start and clean up their dependencies. Run browser tests from the `e2e` workspace with Playwright and axe after Docker Compose reports the production stack healthy.

## Alternatives

Running every test through Compose would make isolated unit checks slower to reproduce. Stubbing dependencies and browser responses throughout would leave container readiness and same-origin request handling unverified.

## Consequences

Developers can run unit tests without Docker. Integration and browser runs require a container runtime, and the browser run also requires Playwright Chromium. CI runs live suites without Moon task-result caching and can reuse downloaded dependencies and image build layers.
