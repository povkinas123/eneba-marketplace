.PHONY: bootstrap dev up down logs migrate seed seed-account seed-production db-reset lint typecheck test \
	test-integration migrations-check build generate generate-sqlc check-sqlc check-generated docs check smoke

LOCAL_AUTH = ./scripts/with-local-auth.sh
LOCAL_ORDERS = ./scripts/with-local-orders.sh
SQLC = proto run go -- -C apps/api run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1

bootstrap:
	proto install
	proto run pnpm -- install --frozen-lockfile
	proto run moon -- sync vcs-hooks

dev:
	@if [ -z "$$DATABASE_URL" ]; then $(MAKE) migrate; fi
	@if [ -z "$$SMTP_HOST" ] && [ "$${EMAIL_PROVIDER:-smtp}" = "smtp" ]; then \
		docker compose up --detach --wait mailpit; \
	fi
	PORT="$${WEB_PORT:-3000}" \
		API_ADDR="$${API_ADDR:-127.0.0.1:8080}" \
		DATABASE_URL="$${DATABASE_URL:-postgres://eneba:eneba-local@127.0.0.1:$${POSTGRES_PORT:-5432}/eneba?sslmode=disable}" \
		SITE_ORIGIN="$${SITE_ORIGIN:-http://127.0.0.1:$${WEB_PORT:-3000}}" \
		AUTH_JWT_ISSUER="$${SITE_ORIGIN:-http://127.0.0.1:$${WEB_PORT:-3000}}" \
		WEB_INTERNAL_ORIGIN="$${WEB_INTERNAL_ORIGIN:-http://127.0.0.1:$${WEB_PORT:-3000}}" \
		PAYMENT_PROVIDER="$${PAYMENT_PROVIDER:-fake}" \
		EMAIL_PROVIDER="$${EMAIL_PROVIDER:-smtp}" EMAIL_FROM="$${EMAIL_FROM:-no-reply@eneba.test}" \
		SMTP_HOST="$${SMTP_HOST:-127.0.0.1}" SMTP_PORT="$${SMTP_PORT:-$${MAILPIT_SMTP_PORT:-1025}}" \
		$(LOCAL_AUTH) proto run moon -- run web:dev api:dev

up:
	$(LOCAL_AUTH) $(LOCAL_ORDERS) docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs --follow

migrate:
	docker compose up --detach --wait postgres
	docker compose build api
	docker compose run --rm --no-deps migrate

seed:
	$(LOCAL_ORDERS) proto run go -- -C apps/api run ./cmd/seed --snapshot ../../data/snapshot/catalog.json

seed-account:
	$(LOCAL_ORDERS) proto run go -- -C apps/api run ./cmd/seed --account

seed-production:
	proto run go -- -C apps/api run ./cmd/seed --production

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
	proto run moon -- run web:test api:test components:test emails:test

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
	PLAYWRIGHT_BASE_URL="$${PLAYWRIGHT_BASE_URL:-http://127.0.0.1:$${WEB_PORT:-3000}}" \
		MAILPIT_BASE_URL="$${MAILPIT_BASE_URL:-http://127.0.0.1:$${MAILPIT_WEB_PORT:-8025}}" \
		$(LOCAL_AUTH) proto run moon -- run --base HEAD --head HEAD web:smoke
