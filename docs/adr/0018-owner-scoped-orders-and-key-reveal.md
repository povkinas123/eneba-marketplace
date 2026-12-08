# 0018. Owner-scoped orders and audited key reveal

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Shoppers need order history and access to purchased game keys. Go already stores order snapshots, sold inventory, and each order's owner through a checkout attempt. The account feature needs to work before checkout can create those records.

## Decision

Resolve the shopper's profile from the verified JWT and use the checkout attempt to scope every order and key query. Treat missing and foreign records alike. Better Auth remains responsible for profile and session management. [Authentication ADR](0016-better-auth-and-api-identity.md)

Keep the existing order states. An order starts as placed and can move to fulfilled once all keys are allocated or to cancelled while it has no sold keys. These transitions run inside the future checkout caller's transaction.

Encrypt redeemable keys with a dedicated application secret and bind the ciphertext to the inventory key ID. Return key material only from an explicit reveal request after the corresponding audit event commits. Let the owner repeat the action, with a separate audit event each time. Seed synthetic orders and encrypted keys in a dedicated local workflow.

## Alternatives

Putting key material in the order response would expose every purchased key on page load. A one-time reveal would prevent a shopper from retrieving a key after a lost response or a move to another device. A separate reveal action limits disclosure and retains an audit trail of successful responses.

## Consequences

Order history and My keys use metadata reads. A key can be revealed only while it belongs to a fulfilled order and the requesting shopper owns that order. The deployment must retain the encryption secret for as long as its ciphertexts are in use. [Account architecture](../architecture.md#account-and-orders) · [Local fixtures](../development.md#account-fixtures)
