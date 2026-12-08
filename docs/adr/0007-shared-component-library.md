# 0007. Shared component library

- **Status** Accepted
- **Date** 2026-12-08

## Context

The marketplace needs a consistent set of reusable controls and layouts across future feature routes. Next.js feature slices own marketplace workflows, while Storybook needs to render the same UI with fixtures. The public Eneba storefront provides a reference for palette, hierarchy, and component anatomy. [Feature slices ADR](0002-feature-slices.md) · [Eneba design reference](../design/eneba-reference.md)

## Decision

Keep shared presentational UI in the private `@repo/components` workspace package. Each public component or helper has an explicit package subpath. Components receive display data and callbacks or slots from consumers. Routes and features supply links, application state, data fetching, formatting, and business behavior.

Use Base UI for Button, Input, Checkbox, Select, and Disclosure. Build IconButton on Button. Keep static markup in server-compatible modules and mark interactive modules as client entry points. Use semantic Tailwind v4 utilities and CVA for finite variants. Merge caller classes with the shared `cn()` helper. [Package guide](../../packages/components/AGENTS.md)

Next.js compiles the package's TypeScript with `transpilePackages`. Both Next.js and Storybook load the exported theme CSS and explicitly register the component source with Tailwind `@source`.

## Alternatives

Feature-local copies would make early pages easy to prototype, but control behavior and appearance would drift as features grew. A full third-party visual kit would provide more components up front and impose more of its visual decisions. Base UI gives the package access to interaction primitives while leaving visual choices in the shared theme.

## Consequences

Add reusable UI and its stories to `@repo/components` and compose page-specific UI in web. Add an export when introducing a public component, and keep its entry point compatible with the intended rendering environment. The library shares styles and interactive behavior across the two consumers and needs explicit source scanning where Tailwind is compiled.
