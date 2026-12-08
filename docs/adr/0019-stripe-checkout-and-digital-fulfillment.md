# 0019. Stripe checkout and digital fulfillment

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

A shopper must explicitly approve the current EUR price before paying. Two shoppers can select the same last key. Stripe confirmation, bank authentication, and webhook delivery can finish in different orders.

## Decision

Next.js renders deferred Stripe Payment Element in test mode. Go locks the cart, verifies the reviewed prices, reserves the full order, and records the payment attempt before creating its PaymentIntent. The browser confirms payment with Stripe. Go fulfills only when Stripe reports a successful payment for that attempt.

Hold inventory for 15 minutes. A decline leaves the reserved attempt available for another card. When the deadline passes, confirm cancellation with Stripe before releasing the keys. If payment succeeded first, sell the reserved keys and fulfill the order. The same transaction records one delivery email for a background sender.

## Alternatives

Creating the payment before reserving inventory can charge two shoppers for one key. Fulfilling from the browser return can miss payments when a shopper closes the tab. Releasing on the local timer alone can race a successful payment.

## Consequences

The shopper can recover a paid order from their account even if the return or the email is delayed. When provider state is unresolved, inventory stays reserved until the next reconciliation. The local fake and Stripe test modes share the fulfillment rules. [Checkout request paths](../architecture.md#checkout) · [Local checkout](../development.md#checkout-and-stripe)
