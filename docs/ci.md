# Continuous integration

Create a feature branch from current `main` and open one draft pull request per feature. Run `make check` and the change-specific commands before requesting review. After approval and a successful `result` check, squash-merge and delete the branch. [Contribution workflow](../CONTRIBUTING.md) · [Local commands](../AGENTS.md#commands)

CI runs on pull requests into `main`, pushes to `main`, and merge-queue groups. The workflow runs on documentation-only pull requests as well. Moon selects app checks by comparing the event's base revision against the checked-out revision. An initial push without a comparison commit runs the full set of selected targets.

## Jobs and estimated runtime

These are elapsed-time estimates for GitHub-hosted Linux runners, excluding queue time. The first four jobs run in parallel. Remeasure the ranges after the first few runs on GitHub.

| Job | Checks | Warm | Cold |
| --- | --- | --- | --- |
| `moon` | Affected lint, formatting, type checks, unit and contrast tests, Go container integration tests, the PostgreSQL migration round trip, and builds including static Storybook | 1–3 min | 3–6 min |
| `e2e` | Storybook axe in both themes, production images, Compose health checks, Chromium flows, and page axe | 1–2 min | 3–5 min |
| `codegen-fresh` | Fresh OpenAPI, client types, sqlc output, and theme artifacts compared with tracked copies | 20–50 sec | 1–2 min |
| `docs` | Markdown lint and formatting, offline link and ADR checks, checker unit tests, and deployment orchestration tests | 15–40 sec | 40–90 sec |
| `result` | Success of all four preceding jobs | Under 15 sec | Under 15 sec |

The setup action caches Proto's pinned tools. The pnpm store cache is keyed by the tool pins and lockfile, and frozen installs reuse the downloaded packages. The Go cache uses the tool pins and module manifests to reuse downloaded modules and compiled packages. Docker BuildKit stores Go and web image layers separately. Manifest-first copies in the Dockerfiles keep dependency layers reusable after source edits. Moon also skips unaffected targets. The integration and browser tests still exercise live containers when scheduled. [CI workflow](../.github/workflows/ci.yml) · [Moon affected checks](https://moonrepo.dev/docs/guides/ci) · [Docker cache](https://docs.docker.com/build/cache/backends/gha/)

## Diagnose failures

- Run `make check` for application checks. Use `make test-integration` with Docker running for the Go container suite, or `make migrations-check` to run only the migration round trip. To reproduce an affected run in a clone with `main`, use `proto run moon -- ci --base origin/main --head HEAD --include-relations :lint :typecheck :test :test-integration :migrations-check :build :format-check`.
- After a one-time `proto run pnpm -- --filter @eneba/e2e exec playwright install chromium`, run `make up` and `make smoke`. Use `make logs` to diagnose startup. CI prints Compose logs and uploads available Playwright reports and test results on failure.
- Run `moon run components:storybook-a11y` after the Chromium install to reproduce component accessibility failures. The same stories run in light and dark, and Storybook treats axe violations as test errors.
- Run `make check-generated` to diagnose generated-file drift. Use `make generate` for HTTP contract changes, `make generate-sqlc` for database changes, and `moon run components:generate-theme` for theme changes. Review and commit the relevant outputs.
- Run `make docs` for documentation failures. The pre-push hook checks local links, anchors, references, and the ADR index using Python's standard library.

The local failure drill temporarily changed the health button's initial-status assertion from `Ready to check` to `Deliberately wrong`. `make test` exited with code 2 and Vitest reported one failure and one pass. After restoring the assertion, the same command passed both Vitest cases and the Go unit suite.

## Protect main

Run the following as a repository administrator after the workflow has reported a check named `result`. For a new branch protection rule, this requires pull request branches to be up to date with `main`, one approving review, linear history, and the single `result` status check. GitHub CLI fills in the owner and repository from the current Git remote.

```sh
gh api --method PUT 'repos/{owner}/{repo}/branches/main/protection' --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["result"]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "required_approving_review_count": 1,
    "dismiss_stale_reviews": true
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
```

For an existing branch protection rule, update only its required status checks.

```sh
gh api --method PATCH 'repos/{owner}/{repo}/branches/main/protection/required_status_checks' --input - <<'JSON'
{ "strict": true, "contexts": ["result"] }
JSON
```

Keep `result` unique among workflows. It runs after its dependencies finish and succeeds only when every prerequisite succeeds. Check that the repository permits squash merging. [GitHub branch protection API](https://docs.github.com/en/rest/branches/branch-protection) · [Required checks and skipped jobs](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

## Hosted releases

Release only a revision whose `main` push passed CI. Use the authenticated Vercel CLI to deploy the same Git SHA to both projects. Verify the API first, then the storefront and its read-only Playwright smoke suite. Keep the Render production release, preview release, and warm-up workflow gates disabled for this topology. The [deployment runbook](deployment.md) covers project settings, the exact Git-backed deployment request, and rollback.

## Dependency updates

Renovate submits dependency updates for review through the same PR checks. The config groups changes to the Node and pnpm toolchain and the Go toolchain so related version pins can be reviewed together. It pins GitHub Actions to commit SHAs. [Renovate config](../renovate.json)

## Open questions

- Which GitHub remote will host the draft PR and first hosted run?
- Who will provide the required approving review after branch protection is enabled?
- Who will own the Renovate installation and triage dependency update pull requests?
- Does the GitHub repository already have a ruleset or merge queue that governs `main`?
- What runtime target should the team adopt after collecting warm and cold GitHub runs, including a change that invalidates both image builds?
