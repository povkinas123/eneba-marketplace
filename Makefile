.PHONY: bootstrap dev up down logs migrate seed db-reset lint typecheck test \
	test-integration migrations-check build generate generate-sqlc check-sqlc check-generated docs check smoke

SQLC = proto run go -- -C apps/api run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1

bootstrap:
	proto install
	proto run pnpm -- install --frozen-lockfile
	proto run moon -- sync vcs-hooks

dev:
	@if [ -z "$$DATABASE_URL" ]; then $(MAKE) migrate; fi
	proto run moon -- run web:dev api:dev

up:
	docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs --follow

migrate:
	docker compose up --detach --wait postgres
	docker compose build api
	docker compose run --rm --no-deps migrate

seed:
	proto run go -- -C apps/api run ./cmd/seed --snapshot ../../data/snapshot/catalog.json

db-reset:
	@set -eu; \
		volume=$$(docker compose config --format json | python3 -c 'import json, sys; print(json.load(sys.stdin)["volumes"]["postgres_data"]["name"])'); \
		docker compose down; \
		if docker volume inspect "$$volume" >/dev/null 2>&1; then docker volume rm "$$volume"; fi
	$(MAKE) migrate

lint:
	proto run moon -- run :lint repo:format-check

typecheck:
	proto run moon -- run :typecheck

test:
	proto run moon -- run web:test api:test components:test

test-integration:
	proto run moon -- run api:test-integration api:migrations-check

migrations-check:
	proto run moon -- run api:migrations-check

build:
	proto run moon -- run web:build api:build components:build

generate:
	proto run moon -- run api-client:generate

generate-sqlc:
	$(SQLC) generate

check-sqlc:
	$(SQLC) diff

check-generated:
	proto run moon -- run --base HEAD --head HEAD repo:codegen-fresh

docs:
	proto run moon -- run --base HEAD --head HEAD repo:docs-lint repo:docs-format repo:docs-check repo:docs-test

check:
	$(MAKE) lint
	$(MAKE) typecheck
	$(MAKE) test
	$(MAKE) build
	$(MAKE) check-generated
	$(MAKE) docs

smoke:
	proto run moon -- run --base HEAD --head HEAD web:smoke
