.PHONY: bootstrap dev up down logs lint typecheck test build generate check-generated check smoke

bootstrap:
	proto install
	proto run pnpm -- install --frozen-lockfile

dev:
	proto run moon -- run web:dev api:dev

up:
	docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs --follow

lint:
	proto run moon -- run web:lint api:lint

typecheck:
	proto run moon -- run web:typecheck api-client:typecheck

test:
	proto run moon -- run api:test

build:
	proto run moon -- run web:build api:build

generate:
	proto run moon -- run api-client:generate

check-generated:
	@set -eu; \
	  tmpdir=$$(mktemp -d); \
	  trap 'rm -rf "$$tmpdir"' EXIT; \
	  proto run go -- -C apps/api run ./cmd/api openapi --output "$$tmpdir/openapi.json"; \
	  proto run pnpm -- --filter @eneba/api-client exec openapi-typescript "$$tmpdir/openapi.json" --output "$$tmpdir/schema.generated.ts"; \
	  diff -u packages/api-client/openapi.json "$$tmpdir/openapi.json"; \
	  diff -u packages/api-client/src/schema.generated.ts "$$tmpdir/schema.generated.ts"

check:
	$(MAKE) lint
	$(MAKE) typecheck
	$(MAKE) test
	$(MAKE) build
	$(MAKE) check-generated

smoke:
	proto run moon -- run web:smoke
