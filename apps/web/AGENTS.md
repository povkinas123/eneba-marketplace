# Web agent guide

Apply the [root guide](../../AGENTS.md) to work in this app.

- Use strict TypeScript and `.ts` or `.tsx` for application code and configuration. Use the App Router in `src/app`. Keep route files focused on composition and framework concerns.
- Keep feature behavior in `src/features/<feature>`. A feature may import its own files and shared libraries. Compose features in app routes. Keep `src/lib` independent of individual features.
- Prefer Server Components. Add a Client Component for interactive behavior. Use `src/lib/api/server.ts` in server code and `src/lib/api/browser.ts` for browser actions. Register browser-accessible operations through typed dispatch in the versioned API Route Handler.
- Exercise relevant interactions for UI changes. Keep Vitest tests with the behaviors they cover. Run `make lint`, `make typecheck`, and `make test` for source changes. Run `make up` and `make smoke` for changes to the health UI, API wrappers, or proxy. The Chromium and axe suite lives in [`e2e`](../../e2e).
