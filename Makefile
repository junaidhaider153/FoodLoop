.PHONY: check lint typecheck test-unit test-integration test-concurrency gate up down logs db-init db-setup db-generate db-migrate

check:
	node scripts/check_consistency.mjs

lint:
	pnpm run lint

typecheck:
	pnpm run typecheck

test-unit:
	pnpm run test:unit

test-integration:
	pnpm run test:integration

test-concurrency:
	pnpm run test:concurrency

gate: check lint typecheck test-unit

up:
	docker compose up -d postgres s3 mailpit

down:
	docker compose down

logs:
	docker compose logs -f

db-init:
	pnpm run db:init

db-setup:
	pnpm run db:setup

db-generate:
	pnpm run db:generate

db-migrate:
	pnpm run db:migrate
