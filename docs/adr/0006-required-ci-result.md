# 0006. Required CI result

- **Status** Accepted
- **Date** 2026-12-07

## Context

Feature pull requests need the same application, container, generated contract, and documentation checks. The set of Moon targets varies with the change, while branch protection needs a single status check with a stable name.

## Decision

Run GitHub Actions for pull requests to `main`, pushes to `main`, and merge-queue groups. Run affected application tasks through Moon and run Playwright, generated-file verification, and documentation validation in separate jobs. Require the `result` job on `main`. It succeeds only when each prerequisite job succeeds. Require feature branches to pass review and CI before squash merging. [CI runbook](../ci.md)

## Alternatives

Requiring every job in branch protection would require a repository settings change whenever a job is renamed or split. A single sequential job would simplify the check list at the cost of longer feedback and less specific failure reporting.

## Consequences

Add new merge-gating jobs to the `result` dependencies and update its success check. Keep workflow triggers broad enough to report `result` on every pull request into `main`. Use package and image caches to keep repeated checks short. Renovate changes go through the same review and CI workflow.
