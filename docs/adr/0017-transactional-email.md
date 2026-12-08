# 0017. Transactional email from Next.js

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Account verification and password reset need transactional email. Go will also need to request an email when an order is delivered. All messages share styling and must be testable locally.

## Decision

Use React Email templates and shared theme tokens in the emails package. Next.js renders HTML and plain text and sends through Resend in deployments and Mailpit SMTP locally. Auth schedules delivery after responding to keep provider timing out of signup and reset responses.

Go requests an order-delivered email through the internal Next.js route. The request uses a dedicated HMAC key and signs the method, path, timestamp, and exact body. Next.js checks the signature and timestamp before parsing the order information. The template constructs its link from the configured public site origin.

## Alternatives

Each service could render and send independently, which would duplicate templates and delivery configuration. A durable outbox would support automatic retries after crashes and requires a worker and delivery state. Add outbox guarantees when an order workflow requires them.

## Consequences

The application can verify email flows locally with Mailpit. Auth delivery is best effort and shoppers can request a fresh link. Go receives a delivery result and can retry later with a new signature. Resend deduplicates a stable order event key within its provider window. The order event will call this transport when the orders feature introduces that event. [Development setup](../development.md#authentication-and-email)
