.PHONY: bootstrap dev up down logs lint typecheck test test-integration build generate check-generated docs check smoke

bootstrap:
	proto install
	proto run pnpm -- install --frozen-lockfile
	proto run moon -- sync vcs-hooks

dev:
	proto run moon -- run web:dev api:dev

up:
	docker compose up --build --wait

down:
	docker compose down

logs:
	docker compose logs --follow

lint:
	proto run moon -- run :lint repo:format-check

typecheck:
	proto run moon -- run :typecheck

test:
	proto run moon -- run web:test api:test components:test

test-integration:
	proto run moon -- run api:test-integration

build:
	proto run moon -- run web:build api:build components:build

generate:
	proto run moon -- run api-client:generate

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
