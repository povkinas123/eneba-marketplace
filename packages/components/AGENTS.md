# Shared components agent guide

Apply the [root guide](../../AGENTS.md) to work in this package.

## Ownership and exports

- Put reusable UI in this package. Accept display data, accessible labels, React slots, and callbacks through typed props. Keep API clients, fetching, routing, application state, and feature behavior in the consumer.
- Give each public component and helper an explicit `package.json` subpath, for example `@repo/components/button`. Keep shared React and React DOM dependencies as peers. Use local imports within the package.
- Keep presentational modules server-compatible when they render static markup. Declare `"use client"` at interactive entry points as required by Base UI and React. Compose consumer callbacks from a client boundary when passing them to client components.
- Preserve Base UI semantics, keyboard handling, and accessible naming in wrappers. Require accessible labels for icon-only actions. Use native landmarks and links for page structure and navigation.

## Styles and theme

- Use Tailwind v4 semantic utilities. Use CVA for finite visual axes such as `variant` and `size`, set explicit defaults, and derive the prop types with `VariantProps`. Use the shared `cn()` helper to merge generated classes and caller classes, with caller classes last.
- Edit `theme.json` to change the theme. Run `moon run components:generate-theme` from the repository root and review both generated outputs. Run `make check-generated` to detect drift. [Eneba design reference](../../docs/design/eneba-reference.md)
- Keep the theme CSS import and Tailwind `@source` in both consumers. Use `data-theme` for light and dark styling so mode selection applies to Base UI portals too.

## Verification

- Add or update a Storybook story for each public component affected. Exercise its meaningful states and keyboard interactions. Storybook uses axe with `test: "error"` in light and dark.
- Run `moon run components:storybook-a11y` after installing Chromium. Verify at least one consumer and run the applicable root checks. [Development guide](../../docs/development.md#shared-components)
