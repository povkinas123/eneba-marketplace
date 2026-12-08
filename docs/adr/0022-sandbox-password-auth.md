# 0022. Password authentication for the sandbox without email

- **Status** Proposed
- **Date** 2026-12-09
- **Supersedes** —

## Context

Reviewers need to sign in, buy a synthetic item with Stripe sandbox, and reveal its key in the storefront. Sending verification mail to reviewers requires a verified sending domain. The existing workaround verifies a dedicated reviewer manually in Neon. The sandbox has its own demo data and needs a repeatable signup flow.

## Decision

Enable password authentication without email on the isolated sandbox storefront with `DEMO_AUTH_WITHOUT_EMAIL=true` in the frontend's Vercel Production environment. New password accounts receive the verified flag at signup. An existing unverified password account receives that flag after a successful password sign-in. In this mode the email address serves only as a login identifier. It is not proof of mailbox ownership.

Disable verification and password reset email flows and the internal order email route on the sandbox storefront. Leave email dispatch unconfigured on the API. Keep owner-scoped checkout and on-site key reveal. Keep the existing verification and delivery policy for deployments that leave the flag unset. The Better Auth session and Go identity contract stay in place. [Identity ADR](0016-better-auth-and-api-identity.md) · [Transactional email ADR](0017-transactional-email.md) · [Vercel hosting ADR](0021-vercel-api-hosting.md)

## Alternatives

- Keep the manual Neon update for each reviewer. It avoids changing the public signup path but requires operator access for each account.
- Set up a verified sending domain. This supports ordinary mailbox verification and recovery when the operator controls a domain.

## Consequences

Reviewers can create password accounts, sign in, and retrieve demo purchases on the storefront. They cannot recover a forgotten password by email or receive order notifications in this mode. Use synthetic addresses and keep reviewer credentials in a private password store.

The verified flags granted in demo mode persist in the database. Keep the demo auth data separate from deployments where mailbox ownership is part of the identity proof. [Deployment runbook](../deployment.md#demo-authentication-without-email)
