---
name: docs-sync
description: "Synchronizes configs/*.yaml, database/drizzle/schema.ts, packages/contracts, and docs/*.md and verifies with check_consistency.mjs."
---
# /docs-sync — Keep Specs, Configs, Schema & Contracts Aligned

1. Compare `configs/*.yaml` values against `packages/contracts/src/*.ts`, `database/drizzle/schema.ts`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md`, and `docs/TDD.md`.
2. Update `docs/CHANGELOG.md` and `docs/DECISION_LOG.md` for any architectural change.
3. Run `node scripts/check_consistency.mjs` and confirm zero errors.
