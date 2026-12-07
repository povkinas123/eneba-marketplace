# 0004. Shared lint and formatting rules

- **Status** Accepted
- **Date** 2026-12-07

## Context

The web app and its TypeScript packages need consistent checks as features grow. The Go API needs to enforce the same feature boundaries. Markdown needs stable formatting and repository links that survive changes to files and headings.

## Decision

Keep the TypeScript presets, ESLint flat config, and Prettier config in workspace packages. Use strict TypeScript with presets for Next.js, libraries, and tests. The web ESLint config uses the boundaries plugin to enforce feature ownership for alias and relative imports. Go uses pinned golangci-lint v2 with gofmt and depguard. Keep the Go architecture test for dependency direction across feature and shared packages.

Use markdownlint-cli2 with its Prettier style, sibling heading checks, and compact tables. Use the same compact layout in Prettier. Check local links and ADR consistency with a repository script that uses Python’s standard library. Run that check in the pre-push hook and run the full docs suite in CI.

## Alternatives

Keeping independent configuration in each package would require updating defaults and rules in several places. Relying on reviewers to enforce import boundaries and check links would delay feedback until review.

## Consequences

Shared configuration changes can affect several projects in one pull request. Keep the boundary probes and checker fixtures current when modifying the rules. External URLs are outside the offline check. A feature that needs another feature’s behavior must use a supported composition point or a shared abstraction.
