# 0002. Feature slices and import boundaries

- **Status** Accepted
- **Date** 2026-12-07

## Context

Web and API changes are expected to land one feature at a time. Sibling features can become coupled when they import each other’s internal files.

## Decision

Organize both apps around the same eight feature names. Let features depend on their own files and shared infrastructure. Compose features at app routes and Go HTTP composition. Use lint to reject sibling-feature imports and shared code that depends on a feature.

## Alternatives

Global controller, service, and view directories would group code by technical role at the cost of scattering feature behavior. Unrestricted feature imports would make ownership and independent changes harder to maintain.

## Consequences

New cross-feature behavior needs a composition point or a truly shared primitive. Tests and lint cover the dependency direction as feature directories grow.
