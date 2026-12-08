# 0009. PostgreSQL storage and migrations

- **Status** Accepted
- **Date** 2026-12-08

## Context

The marketplace needs durable catalog and order data, inventory reservations, and a repeatable database setup for local development and CI. The Go API owns marketplace behavior and organizes code by feature. The design includes multiple sellers for a product and editorial placement of products on the home page. [Feature slices ADR](0002-feature-slices.md) · [Eneba design reference](../design/eneba-reference.md)

## Decision

Use PostgreSQL, pgx for the API's pooled connections, Goose for versioned SQL migrations embedded in the API binary, and sqlc for feature-owned queries and generated Go packages. Compose and Testcontainers use the same pinned PostgreSQL image and extension bootstrap. The image installs `pg_trgm`, `unaccent`, and `citext` on a fresh volume. Goose owns the application schemas, runs with an advisory lock, and can roll those schemas back while retaining the extensions. [Development guide](../development.md#database-commands)

### Marketplace data

- **Catalog and search.** Products describe platform and region. Sellers publish offers against products, with one offer per seller and product. Active products have a trigram index on their names, so search can query catalog data directly. Home has its own schema to manage section content and display order. Placement rows reference catalog products and allow curators to place the same product in multiple sections.
- **Money.** Use `bigint` euro cents so PostgreSQL and Go can compare, multiply, and sum amounts exactly with integers. EUR has 100 cents per euro, so €10.99 is stored as `1099`. A purchase records its total and snapshots the unit prices and display names on its lines. Later catalog edits leave those snapshots intact. Checkout will calculate the total and write the snapshots in one transaction. Supporting additional currencies requires an explicit currency and minor-unit model.
- **Key inventory.** An offer has individual keys with ciphertext payloads. A key can be `available`, `reserved`, or `sold`. The status records the lifecycle, while `reserved_until` gives a reserved key's checkout attempt a bounded lease. An elapsed lease still has status `reserved` until a transaction reclaims it. The eventual reservation and sale queries will lock rows and check ownership and expiry inside the transaction. A row check requires reservation fields only for reserved keys and an order line only for sold keys. A composite foreign key ensures a sold key belongs to the offer on its order line. Partial indexes serve available-key selection and expired-lease scans.
- **Cart and order ownership.** A cart belongs to a profile or is identified by the digest of a random guest token. Checkout requires the profile that owns the cart, enforced by a composite foreign key. A cart-scoped idempotency key identifies an attempt, and each attempt can create at most one order. Order ownership follows the attempt's profile, keeping history tied to the marketplace account.

### Future authentication

The auth feature will configure Better Auth for an `auth` schema with PostgreSQL UUID IDs. Generate and review its `user`, `session`, `account`, and `verification` definitions with the selected configuration and plugins, then apply those definitions in a Goose migration. In that migration, add a nullable unique `account.profiles.auth_user_id` foreign key to `auth."user"(id)` with `ON DELETE SET NULL`. Link existing profiles only after verifying the identity mapping. A profile's own ID continues to identify its carts and order history when the auth identity is removed. [Better Auth PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql) · [Better Auth database schema](https://better-auth.com/docs/concepts/database)

## Alternatives

An init script could build the whole database on first startup, but the image would skip those changes on existing volumes. Versioned migrations also provide a rollback check. An ORM would manage query construction and schema state in another layer. sqlc keeps the SQL reviewable and derives Go types from the migration files. Decimal columns can represent money exactly and support additional precision. Integer cents match the EUR contract and use native Go integers.

## Consequences

Changes to application tables go through Goose, and changes to feature queries regenerate their sqlc packages. The migration round-trip test verifies schema removal and recreation against PostgreSQL. Persistent order records restrict deletion of referenced commerce rows. Database initialization requires a role that can install the three extensions. [Architecture diagram](../architecture.md#initial-marketplace-schema) · [Local database commands](../development.md#database-commands)
