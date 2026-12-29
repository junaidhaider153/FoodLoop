# Changelog — FoodLoop

All notable documentation, architecture, schema, and application changes are tracked here following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.5.0] - 2026-12-29 — Gap review
### Fixed
- Auto-accept bypassed the reservation cap; donor confirmation had no lock; disputes could freeze stock before handover.
- Leaflet could not draw the configured vector map style; removed unused Supabase variables.
### Added
- `canOpenDispute` with tests, account erasure and session revocation requirements, tests T-33 to T-37, ADR-026 to ADR-028.

## [1.4.0] - 2026-12-29 — Buildability and pilot-scope review
### Fixed
- Local storage: replaced the unmaintained MinIO image with SeaweedFS; buckets are now created.
- Security: `drizzle-orm` 0.45.x (GHSA-gpj5-g38j-94v9).
- Tooling: typecheck builds contracts first; DB suites can no longer pass vacuously once the engine exists; rule size limit corrected.
- Design: deadline checks use `statement_timestamp()`; lapsed holds cannot be accepted; suspension takes effect; idempotency scoped to the concrete path; 17 tables, not 16.
- Plan: ticket dependency gaps (auth email before the mailer; race tests before accept/cancel/expire existed).
### Added
- `docs/RISKS_AND_VALIDATION.md`, tests T-26 to T-32, ADR-019 to ADR-025, `scripts/run_db_tests.mjs`, `RESOURCE_BUSY` error code.
### Changed
- Pilot scope trimmed; first deployment moved to the end of Phase 1; pilot runs on one VM.

## [1.3.0] - 2026-12-28 — Deep Engineering Audit & Cross-Document Sync
### Fixed
- **Concurrency & Idempotency (`docs/TDD.md`):** Fixed Step 0/Step 1 claim self-match bug via `INSERT ... ON CONFLICT DO NOTHING RETURNING id`; added explicit admin dispute-resolution inventory reconciliation math (§4.3).
- **Handover Security (`docs/TDD.md`, `packages/contracts`):** Enforced donor-first confirmation and blocked `CANCEL`, `POST /pickup-pass`, and parent `WITHDRAW` cancellation once `donor_confirmed_handover_at` is set (`canCancelReservation`, `canIssuePickupPass`, `T-25`).
- **PostGIS SQL Ordering (`database/sql/001_postgis_and_invariants.sql`):** Enforced SRID 4326 on `location` and `public_location` *before* creating functional GiST indexes.
- **Validation Contracts (`packages/contracts/src/schemas.ts`, `test/rules.test.ts`):** Enforced `nactaProscribedListChecked: true` on `APPROVED`, forbade sending both `qrToken` and `fallbackPin`, and added `WithdrawDonationBodySchema`, `OpenDisputeBodySchema`, and `ResolveDisputeBodySchema`.
- **Cross-Document Consistency:** Synchronized `public_location::geography`, `POST /pickup-pass`, `pnpm db:setup`, `Node 24`, solo gate-driven roadmap headers, `T-01`–`T-25` matrix, `DATABASE_SCHEMA.md` 16-table catalog, `configs/reservation_policy.yaml` (`use_skip_locked: false`), `configs/geospatial.yaml`, `.agents/skills/`, `Makefile`, and `scripts/check_consistency.mjs`.

## [1.2.0] - 2026-12-28 — Solo rebuild
- Fixed reservation hold cap, idempotency, sweep lock order, no-show and half-confirmed handovers, location leak, SRID, database setup and CI.
- Added contract tests, first migration, lockfile, `auth_tokens`, `public_location`, `donor_reported_quantity`, tests T-19 to T-24.
- Re-planned for one developer; added `LESSONS_FROM_PROTOTYPE.md`.

## [1.1.0] - 2026-12-28 — Development-Ready Engineering & Documentation Package
### Added
- Complete development-ready documentation suite (`docs/PRD.md`, `TRD.md`, `TDD.md`, `SRS.md`, `ROADMAP.md`, `DEVELOPMENT_PLAN.md`, `MVP_FAST_TRACK.md`, `AI_AGENT_ARCHITECTURE.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `TESTING_STRATEGY.md`, `DEPLOYMENT.md`, `DECISION_LOG.md`, `UI_SPEC.md`, `RESEARCH_AND_VERIFICATION.md`, `ANTIGRAVITY_GUIDE.md`, `PRIVACY_AND_TERMS_DRAFT.md`, `REVIEW_REPORT.md`).
- AI coding agent engineering constitution (`AGENTS.md`), 4 always-on rule files (`.agents/rules/*.md`), 10 phase & audit slash-command skills (`.agents/skills/*/SKILL.md`), and `ANTIGRAVITY_MASTER_PROMPT.md`.
- Executable YAML policies (`configs/reservation_policy.yaml`, `geospatial.yaml`, `compliance_punjab.yaml`, `agent.yaml`).
- Authoritative Drizzle ORM schema (`database/drizzle/schema.ts`), PostGIS + append-only trigger SQL (`database/sql/001_postgis_and_invariants.sql`), and synthetic Punjab food-category seed (`002_seed_synthetic_punjab.sql`).
- Shared TypeScript `@foodloop/contracts` package with Zod schemas, pure state machine transition tables, PFA 15% shelf-life evaluator, and coordinate privacy fuzzer.
- Zero-cloud local Docker Compose stack (PostgreSQL 16 + PostGIS 3.4, MinIO, Mailpit), GitHub Actions CI quality gate, and automated `scripts/check_consistency.mjs`.

## [1.0.0] - 2026-12-27 — Initial Technical Research & Architecture Blueprint
- Initial pre-development research report establishing problem statement, PFA 2019 regulatory analysis, modular monolith baseline, and transactional reservation principles.
