# 0015. Cart intent and live quotes

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Guests can shop before authentication ships. Carts select individual seller offers. Catalog prices and available keys can change between the product page and the cart.

## Decision

Store guest selections in a versioned browser record at `eneba:cart`. Use the existing profile-owned PostgreSQL carts for signed-in shoppers. The badge counts requested units, including lines with stock issues.

The Go cart feature quotes exact offer IDs from live prices and counts available keys. The previous price supplied by the shopper is a comparison value. An unfillable line stays in the cart and is excluded from the subtotal. Quotes read inventory without reserving it.

Next.js Server Actions call Go directly. Every quote bypasses the data cache. Successful signed-in mutations expire the tag for that profile's stored selections. The client provider updates guest state after a successful quote and keeps the root layout independent of session reads.

## Future sign-in merge

After Better Auth resolves the stable profile, send the guest snapshot to a signed-in merge operation. Combine quantities by offer ID in one transaction and record the result against the profile and guest cart IDs so a retry cannot increment quantities twice. Requote the merged selections and show stock and price changes. If cart limits prevent the merge, retain the guest snapshot for the shopper to resolve. Clear the acknowledged browser snapshot after success, then switch the page and header to the signed-in cart. Keep the identity check on the server. [PostgreSQL authentication plan](0009-postgresql-storage-and-migrations.md#future-authentication)

## Alternatives

- A server record for every guest would require issuing and managing guest credentials before authentication ships.
- A cart that stores prices as authoritative would miss price and inventory changes before checkout.
- Automatically reducing quantities would drop part of the shopper's request without their input.

## Consequences

Guests keep the cart in the current browser. Signed-in shoppers can keep selections across devices once authentication is connected. Checkout must quote again and reserve inventory in its own transaction. [Cart request flow](../architecture.md#cart)
