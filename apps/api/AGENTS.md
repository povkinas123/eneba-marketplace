# API agent guide

Apply the [root guide](../../AGENTS.md) to work in this app.

- Keep business behavior under `internal/features/<feature>`. Depend on the same feature and shared packages. Use the HTTP composition layer to wire multiple features together.
- Register each Huma operation with its complete versioned path and typed request and response. Use the same router for serving and schema export.
- Test Go behavior in the owning package and verify HTTP behavior with `httptest`. Put tests that need Docker in `internal/integration` with the `integration` build tag. Run `make lint` and `make test` after Go changes and `make test-integration` when changing live service integration.
- For contract changes run `make generate`, review both generated artifacts, and run `make check-generated` and `make smoke` against the healthy Compose stack.
