# 0008. Generated theme and accessibility checks

- **Status** Accepted
- **Date** 2026-12-08

## Context

The shared components need light and dark themes for both Next.js and Storybook. CSS utilities and TypeScript tests need the same token values, and each component's accessibility needs verification under both palettes. [Shared component library ADR](0007-shared-component-library.md)

## Decision

Use `packages/components/theme.json` as the source for semantic colors, typography, spacing, radii, and shadows. A portable Node generator at `packages/components/scripts/gen-theme.mjs` emits `packages/components/src/theme.css` and `packages/components/src/theme-tokens.ts`. CSS exposes the semantic Tailwind v4 utilities and uses `data-theme` for mode selection. The generated TypeScript tokens feed the component contrast test. Track the generated files and check them for drift through `make check-generated`.

Use Storybook 10 with its accessibility addon set to `test: "error"`. Run the same stories through the Vitest addon in headless Chromium under separate light and dark projects. Test theme-dependent text and control contrast at the token layer, and run axe against rendered stories in both modes. Keep the existing browser axe check for the composed Next.js page. [Development guide](../development.md#shared-components) · [CI runbook](../ci.md)

## Alternatives

Keeping CSS and TypeScript tokens by hand would create two sources for the same values. A larger token build system would add dependencies and configuration for two simple outputs. Visual inspection or a single axe run would leave contrast regressions in the second mode undetected.

## Consequences

Edit the JSON source and regenerate both artifacts in the same change. A stale artifact fails the generated-file check, contrast regressions fail the token test, and axe violations fail the component's Storybook project. New components need representative state and interaction stories in addition to checks on the page where they are used.
