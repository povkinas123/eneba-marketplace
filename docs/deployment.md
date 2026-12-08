# Deploy the sandbox demo

Two Vercel Hobby projects serve the demo. `eneba-marketplace` serves Next.js and `eneba-api` runs the Go HTTP server in a container. Neon Free stores the catalog, accounts, orders, and durable checkout work. This setup is for a personal, non-commercial demo with synthetic inventory and Stripe sandbox payments. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Neon Free](https://neon.com/pricing) · [ADR 0021](adr/0021-vercel-api-hosting.md)

## Provision the projects

1. **Keep the old workflow disabled.** In GitHub **Settings → Secrets and variables → Actions**, leave `DEPLOY_PRODUCTION_ENABLED`, `DEPLOY_PREVIEWS_ENABLED`, and `KEEP_WARM_ENABLED` unset or set to `false`. Those workflows target the legacy Render deployment. GitHub CI still verifies the revision before release.
2. **Configure the web project.** Keep `eneba-marketplace` in the repository owner's personal Vercel scope. Connect the GitHub repository, select the Next.js preset, set the Root Directory to `apps/web`, and include source outside that directory. Track `main` for Production and expose system environment variables. The [web project configuration](../apps/web/vercel.json) supplies the install and build commands. Allow public access to the canonical production origin for reviewers and the Go API's JWKS lookup. Preview protection can remain enabled.
3. **Configure the API project.** In the same Vercel scope, link `eneba-api` to the same GitHub repository. Select the Container preset and set the Root Directory to `apps/api` so [Dockerfile.vercel](../apps/api/Dockerfile.vercel) builds with that directory as its context. Track `main`, expose system environment variables, and allow public requests to the production API origin so Stripe can reach the webhook. The [API project configuration](../apps/api/vercel.json) supplies the maintenance schedule. Both project configurations disable automatic Git deployments. [Vercel monorepos](https://vercel.com/docs/monorepos) · [Vercel Container runtime](https://vercel.com/kb/guide/docker)
4. **Reuse the demo database.** Point both projects' runtime `DATABASE_URL` at the existing Neon TLS pooler. Reuse the production `ORDER_KEYS_SECRET` on the API. It is the base64-encoded 32-byte key used by the catalog seed. For a fresh Neon database, first run [the initialization SQL](../infra/postgres/init.sql) in the Neon SQL Editor to enable `pg_trgm`, `unaccent`, and `citext`. Preserve the existing catalog on a cutover. [Neon pooling](https://neon.com/docs/connect/connection-pooling)
5. **Create the new Stripe endpoint.** In the existing sandbox's Workbench, create an HTTPS snapshot event destination at the new API origin's `/v1/webhooks/stripe`. Subscribe to `payment_intent.succeeded`, `payment_intent.payment_failed`, and `payment_intent.canceled`. Set `PAYMENT_PROVIDER=stripe` on the API. Use the existing sandbox API key and the signing secret for the new destination on the API. Keep the matching sandbox publishable key on the frontend. [Stripe webhooks](https://docs.stripe.com/webhooks)
6. **Configure auth and optional email.** Keep `SITE_ORIGIN` on both projects and `WEB_INTERNAL_ORIGIN` on the API pointed at the canonical frontend HTTPS origin. Retain the frontend's Better Auth secret and set `AUTH_CLIENT_IP_HEADER=x-vercel-forwarded-for`. If you control a sending domain, verify its DNS records in Resend, create a domain-scoped sending key, disable click and open tracking, and set the email variables below. Otherwise use [demo authentication without email](#demo-authentication-without-email). [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction) · [Vercel request headers](https://vercel.com/docs/headers/request-headers)

### Environment variable names

Enter project secrets directly in the relevant Vercel environment settings. The entries below describe the current setup.

| Service or scope | Names and values |
| --- | --- |
| API Production | `PORT=8080`, `API_BACKGROUND_MODE=scheduled`, `CRON_SECRET` (random, at least 32 characters of visible ASCII without spaces), pooled `DATABASE_URL`, existing `ORDER_KEYS_SECRET`, `SITE_ORIGIN`, `WEB_INTERNAL_ORIGIN`, `PAYMENT_PROVIDER=stripe`, sandbox `STRIPE_SECRET_KEY`, new `STRIPE_WEBHOOK_SECRET` |
| API Production, optional Resend | `EMAIL_HMAC_SECRET`, matching the frontend's value |
| Frontend Production | Server-only `API_ORIGIN` set to the canonical API HTTPS origin, `SITE_ORIGIN`, pooled `DATABASE_URL`, `BETTER_AUTH_SECRET` (at least 32 characters), `AUTH_CLIENT_IP_HEADER=x-vercel-forwarded-for`, sandbox `STRIPE_PUBLISHABLE_KEY` |
| Frontend Production, demo without email | `DEMO_AUTH_WITHOUT_EMAIL=true` |
| Frontend Production, optional Resend | `EMAIL_PROVIDER=resend`, `EMAIL_FROM` set to the verified sender, `RESEND_API_KEY`, `EMAIL_HMAC_SECRET` matching the API |
| Frontend Production, optional GitHub sign-in | `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` for an app registered to the canonical frontend origin with callback path `/api/auth/callback/github` |
| Frontend Preview | Server-only `API_ORIGIN` set to the canonical API HTTPS origin |
| Vercel platform | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_PREVIOUS_SHA`, `VERCEL_DEPLOYMENT_ID` |
| Trusted migration and seed machine | Direct `DATABASE_DIRECT_URL`. Seeding also uses `ORDER_KEYS_SECRET` from the API's secret store. |

Keep `MIGRATE_ON_START` unset on Vercel. Keep the direct database connection on the trusted operator machine. Production-only settings belong in the Production scope. Catalog previews use anonymous reads from the API and keep sign-in, cart, and checkout on the canonical storefront.

## Release from green main

1. Fetch `origin/main` and check its full commit SHA. In GitHub Actions, confirm that the matching `main` push passed `CI` before releasing. If `main` advances, check CI for the new SHA before continuing.
2. From a trusted local checkout at the passing commit, load `DATABASE_DIRECT_URL` into the process environment from the secret store. Run the migration command from the repo root. Goose uses the direct connection to hold its session advisory lock. Run migrations once as an operator step so container cold starts can open the pool and serve requests. If the demo database is empty, load the API's `ORDER_KEYS_SECRET` into the same environment and run `make seed-production`. The seed refuses to overwrite an existing catalog. Clear the shell secrets afterward. [Seed decision](adr/0010-local-catalog-snapshot.md)

   ```sh
   proto run go -- -C apps/api run ./cmd/api migrate up
   ```

3. Deploy the API from the verified Git SHA in Production. Confirm the canonical API's `/healthz` reports `status: "ok"` and the full `sha`. Confirm Vercel Schedules lists an enabled `maintenance` schedule for this deployment. Inspect a run for a `204` response on `POST /internal/maintenance`. Vercel sends the deployment's `CRON_SECRET` in the authorization header. A POST without that header should return `401`. [Handling scheduled runs](https://vercel.com/docs/schedules/handle-runs)
4. Confirm the frontend's Production and Preview `API_ORIGIN` settings point to the new API. Deploy the frontend from the same Git SHA in Production. Confirm the canonical storefront's `/api/healthz` reports `status: "ok"`, the same full `sha`, and the frontend deployment ID. For an existing catalog, [backfill the artwork](#backfill-catalog-artwork) after the storefront serves the new assets.
5. Run the anonymous smoke suite against the canonical storefront. If the checkout has no Playwright browser yet, install Chromium with `proto run pnpm -- --filter @eneba/e2e exec playwright install chromium`. After smoke, repeat both revision checks.

   ```sh
   PLAYWRIGHT_BASE_URL=https://YOUR-FRONTEND-ALIAS.vercel.app \
     proto run pnpm -- --filter @eneba/e2e exec playwright test tests/production.spec.ts --grep @smoke
   ```

6. After anonymous smoke passes, disable the old Render Workbench destination. [Verify checkout and key reveal](#verify-checkout-and-key-reveal) with a new test payment. Both endpoints share the Neon event table, so only the new destination should receive this payment's events. After verification, suspend the old service so its workers stop claiming work from Neon. Preserve the old configuration and re-enable its destination if you roll back to Render.

### Create an exact Git-backed Vercel deployment

Run `vercel login` to authenticate the CLI. Set the shell variables `vercel_scope` and `vercel_team_id` from your personal Vercel scope. Set `github_repo_id` to the numeric repository ID, and `release_sha` to the full green `main` SHA. Set `project_name` and `project_id` for the one project you are releasing. The request makes Vercel build the connected repository at that revision, with the selected project's environment settings. Run it for the API, verify the API, then repeat for the storefront.

```sh
deployment_request=$(python3 - "$project_name" "$project_id" "$github_repo_id" "$release_sha" <<'PY'
import json
import sys

name, project, repo_id, sha = sys.argv[1:]
print(json.dumps({
    "name": name,
    "project": project,
    "target": "production",
    "gitSource": {"type": "github", "repoId": int(repo_id), "ref": "main", "sha": sha},
}))
PY
)
printf '%s\n' "$deployment_request" |
  vercel api "/v13/deployments?teamId=${vercel_team_id}&forceNew=1" \
    --scope "$vercel_scope" -X POST --input -
```

Record the returned deployment ID and check the deployment dashboard until it serves the production alias. If Vercel requires initial project settings for a project's first deployment, use **Deployments → Create Deployment** in that project and enter the full green SHA, with the linked project settings and Production target. Build readiness alone does not confirm that an alias serves the release. Use the health checks above. [Vercel CLI API](https://vercel.com/docs/cli/api) · [Create a deployment](https://vercel.com/docs/rest-api/deployments/create-a-new-deployment) · [Dashboard deployment from a Git reference](https://vercel.com/docs/git#creating-a-deployment-from-a-git-reference)

## Backfill catalog artwork

New sandbox databases receive artwork URLs with the catalog seed. For a populated sandbox database, deploy the storefront first and confirm it serves `/seed/products/mosslight-harbor/cover.webp` and `/seed/products/orbit-workshop/gift-card.webp` from the canonical origin.

Run the complete [catalog artwork SQL](../infra/postgres/demo-product-art.sql) in the Neon SQL Editor for the existing sandbox database. It fills blank or missing primary images on exact synthetic product matches and preserves existing images, gallery entries, and all other catalog and purchase data.

The original sandbox seed should return `expected_products=400`, `matched_products=400`, `updated_products=399`, and `expected_images=400`. A rerun should return `updated_products=0`. The `preserved_other_images` count reports existing custom artwork. If `matched_products` is lower than expected, check the selected Neon branch and database and review catalog differences before taking further action.

Purge the storefront's Data Cache after the update with `vercel cache purge --project eneba-marketplace --type data`. Open `/p/demo-nintendo-01`, `/p/demo-steam-02`, and `/p/demo-gift-cards-01` on the storefront to confirm the Orbit Workshop gallery, a new game cover, and a gift card image.

## Demo authentication without email

For the isolated sandbox storefront, set `DEMO_AUTH_WITHOUT_EMAIL=true` on the frontend's Vercel **Production** environment and release the passing revision. Leave `EMAIL_PROVIDER`, `EMAIL_FROM`, `RESEND_API_KEY`, and the frontend and API copies of `EMAIL_HMAC_SECRET` unset for this deployment. The API can still fulfill Stripe sandbox orders and reveal keys in the account. Resend's test sender only reaches the email address on the Resend account. [Resend testing-domain restriction](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Demo authentication ADR](adr/0022-sandbox-password-auth.md)

Create a reviewer account on the public storefront with a unique, non-deliverable demo email address, such as a unique local part at `marketplace.example.invalid`, then sign in with its password. New password accounts become verified on creation. Existing password accounts become verified after a successful sign-in with their current password. If you already have the reviewer's credentials in macOS Passwords or Keychain, use that entry. Share credentials with reviewers privately through your password manager. Reviewers who use the same account share its cart and order history.

The demo uses email addresses as login identifiers only. Signup and sign-in establish no proof of mailbox ownership. Email verification links, verification resends, password resets by email, and order email notifications are unavailable in this mode. Keep the flag unset on regular deployments that use email verification. Demo verification flags persist in the sandbox database, so use separate auth data for any deployment that relies on mailbox ownership.

## Verify checkout and key reveal

On the canonical storefront, sign in with a verified shopper or a demo reviewer account. Buy a synthetic key with a Stripe test card, open the protected order, and reveal the key. Check that the new Workbench destination shows successful webhook delivery. When Resend is configured, also verify that the order notification arrives and links to the order detail. Keep the demo key, password, checkout return URL, and authentication links out of logs and test artifacts. [Stripe test cards](https://docs.stripe.com/testing) · [Checkout reconciliation](architecture.md#checkout)

## Operate the demo

- **Maintenance.** The static Vercel Schedule is due every 15 minutes. Hobby adds a 15-minute jitter window, so about 30 minutes can elapse between successful dispatches even under normal conditions. Failed runs, missed runs, or a backlog can delay reconciliation further. Stripe webhooks still settle completed payments immediately. Expired checkout leases, email outbox dispatch when configured, and bestseller refresh run in bounded passes. Check the schedule's run history for failures. [Vercel Schedules limits](https://vercel.com/docs/schedules/limits)
- **Webhook and email recovery.** Use Workbench delivery history to resend a failed sandbox event. Committed event IDs are deduplicated. Check the order before repeating payment. If fulfillment has committed, the delivery job is separate. Check Resend delivery status and repair the sender or HMAC configuration before checking a later maintenance run. [Stripe retries](https://docs.stripe.com/webhooks#event-delivery-behaviors)
- **Secret rotation.** Update the scoped values and release the green commit again. Pass the same HMAC key to both projects when using Resend. A Vercel Schedule uses the `CRON_SECRET` from its active deployment. Keep `ORDER_KEYS_SECRET` stable while it encrypts inventory. Preserve Better Auth signing and encryption continuity when rotating its secret. [Vercel schedule secrets](https://vercel.com/docs/schedules/handle-runs#which-cron_secret-value-vercel-sends)
- **Rollback.** Select previously green, paired deployments that can read the current database schema. Restore the API and frontend production deployments, confirm the frontend points at the chosen API, check which Stripe Workbench destination is active, and repeat the health and smoke checks. Keep the database migrated. To restore the original Render topology, consult the original green revision's runbook with `git show 88c51d8:docs/deployment.md` before using its Blueprint and legacy release workflows. [Legacy hosting decision](adr/0020-free-tier-deployment.md)
