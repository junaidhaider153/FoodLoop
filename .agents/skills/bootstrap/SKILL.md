---
name: bootstrap
description: "Day-0 environment verification for FoodLoop: checks Node >=24, pnpm, Docker (PostGIS/SeaweedFS/Mailpit), .env, and consistency checker before writing feature code."
---
# /bootstrap — Day-0 Environment Verification

Do NOT write application feature code in this skill. Verify readiness only:
1. Read `AGENTS.md`, `.agents/rules/*.md`, `configs/*.yaml`, and `docs/MVP_FAST_TRACK.md`.
2. Verify `node -v` (`>=24.0.0`), `pnpm -v` (10.x), and Docker (`docker --version`).
3. Confirm `.env` exists (copied from `.env.example`) without printing any secret values.
4. Run `node scripts/check_consistency.mjs` and confirm exit code 0.
5. Start local zero-cloud stack (`docker compose up -d postgres s3 mailpit`) and verify PostgreSQL `pg_isready`, SeaweedFS S3 `:8333`, and Mailpit `:8025`.
6. Summarize readiness and confirm the next skill is `/phase-0-concurrency-poc` (`T0.1`–`T0.5`).
