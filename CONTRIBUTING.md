# Contributing to FoodLoop

Thank you for helping build open-source food-rescue infrastructure!

## Development Workflow

1. Fork and clone the repository.
2. Ensure Node.js `>=24` (`.nvmrc`), `pnpm >=10`, and Docker are installed.
3. Copy `.env.example` to `.env` and start local infrastructure (`docker compose up -d postgres s3 mailpit`).
4. Read `AGENTS.md` and `docs/DECISION_LOG.md` before changing schema, concurrency, or compliance logic.
5. Create a feature branch (`feat/<topic>`, `fix/<topic>`, `docs/<topic>`) from `main`.
6. Use Conventional Commits (`feat(reservations): enforce lock ordering [T1.6]`).
7. Run `pnpm run gate` (consistency check, lint, typecheck, unit tests) and `pnpm run test:concurrency` before opening a Pull Request.

## Regional Compliance Packs

FoodLoop ships with the `pk-punjab` compliance pack (`configs/compliance_punjab.yaml`, `packages/contracts/src/compliance.ts`). Contributors from other regions can add new compliance packs without modifying the core reservation engine.
