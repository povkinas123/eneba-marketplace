# 0001. Moon monorepo and pinned tools

- **Status** Accepted
- **Date** 2026-12-07

## Context

The Next.js app and Go API share a generated contract. Developers need to run checks across both languages and reproduce builds on the host and in containers.

## Decision

Keep both apps and shared TypeScript packages in one repository. Use Proto to pin the toolchain, pnpm workspaces and a catalog for dependencies, and Moon for project tasks and code generation order. Use Make as the contributor entry point for cross-project checks and Docker Compose.

## Alternatives

Separate repos would require independent releases and a contract publishing step. A Make-only repo could run shared commands but would require manual tracking of project dependencies and reusable task configuration.

## Consequences

Tool and dependency upgrades update the pins, lockfiles, affected Dockerfiles, and development docs together. Contributors use the pinned toolchain for checks and generated contract changes.
