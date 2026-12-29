# Review Report — v1.4 (Buildability & Pilot Scope)

## v1.5 (2026-12-29)
Checked: clean install, database setup twice, gate, build and audit passed on v1.4 before editing; the SeaweedFS
4.55 release was run directly (buckets created, anonymous read refused, signed read works). The Docker file itself
was not run. Found by reading the design: auto-accept hoarding, unlocked donor confirmation, early disputes, missing
map plugin, no erasure or session-revocation rule. Tests T-33 to T-37 are specified, to be written with the code.
Still open: one moderate `pnpm audit` advisory (esbuild via drizzle-kit, development only).

**Date:** 2026-12-29 | **Verdict:** the core design is sound and was kept. v1.3 could not be started as written (storage image), and had gaps in trust, time handling and planning.

| # | Severity | Problem in v1.3 | Fix | How checked |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Blocker | `minio/minio` image no longer maintained or published; no bucket creation | SeaweedFS with bucket creation | Release binary tested; Docker not run |
| 2 | High | `drizzle-orm` 0.44 SQL injection advisory (reported as dev tooling only) | `^0.45.4` | `pnpm audit`, no schema drift |
| 3 | High | `test:concurrency` passed with zero tests | Runner that fails once the engine exists | Run |
| 4 | High | Suspended or expired organisations still discoverable and reservable | ADR-024, TDD §9, T-26/27 | Design review |
| 5 | High | `NOW()` after a lock wait ignores a passed deadline | `statement_timestamp()` | Reproduced on PostgreSQL 16 |
| 6 | High | A lapsed hold could be accepted while the worker was down | Accept checks hold expiry | Design review |
| 7 | High | No way to create the first admin | `pnpm admin:create` (T1.1) | Design review |
| 8 | Medium | Upload finalize step missing for images; size not enforceable | Upload through the API | Design review |
| 9 | Medium | Missing endpoints (own listings, categories, own organisation, dispute queue) | API catalogue | Design review |
| 10 | Medium | Plan needed email, accept and expiry before building them | Re-ordered tickets | Design review |
| 11 | Medium | 16 vs 17 tables | Corrected | Counted in the database |
| 12 | Medium | Email alerts to all NGOs would exceed free limits | ADR-023 | Vendor docs |

**Still open:** apps are not written; `lint` is a placeholder until T0.1; one moderate `esbuild` advisory via `drizzle-kit`; Schedule I/II columns unconfirmed; legal points need counsel; production compose and Dockerfiles arrive in T1.9.

---

# Earlier Review: v1.3 (Deep Engineering & Consistency Audit)

**Date:** 2026-12-28 | **Verdict:** v1.2 made major strides (verified Drizzle migration, real contract tests, hold-cap org lock, `public_location`, `auth_tokens`, solo re-plan). This v1.3 audit fixes **5 remaining technical/security bugs** and eliminates **12 cross-document contradictions** so every file is 100% ready for Ticket `T0.1`.

## Fixed in v1.3 Audit

| # | Bug / Gap Found in v1.2 | Fix Applied in v1.3 |
| :-: | :--- | :--- |
| **1** | **Idempotency self-match bug (`TDD.md` §2):** Step 0 inserted a claim row with `response_status = NULL`, then Step 1 immediately read it and instructed returning `response_status` on hash match — breaking the first request. | Changed Step 0 to `INSERT ... ON CONFLICT DO NOTHING RETURNING id`; only run Step 1 replay lookup when `rowCount === 0` and assert `response_status IS NOT NULL`. |
| **2** | **Post-handover cancel & pass-rotation exploit (`TDD.md` §4.2, `state-machine.ts`):** After donor confirmed handover (`donor_confirmed_handover_at IS NOT NULL`), NGO could still call `CANCEL` (releasing stock while keeping food), rotate pass, or confirm receipt before donor scanned QR/PIN. | Enforced donor-first confirmation, blocked `CANCEL`/`POST /pickup-pass`/parent `WITHDRAW` cancellation once `donor_confirmed_handover_at` is set, added `canCancelReservation()` & `canIssuePickupPass()` helpers + tests, and added `T-25`. |
| **3** | **PostgreSQL SRID `ALTER COLUMN` after expression index (`001_postgis_and_invariants.sql`):** Created functional GiST index `(location::geography)` *before* altering column SRID from 0 to 4326. | Reordered SQL so SRID 4326 enforcement runs **first**, then creates `org_locations_public_geog_idx` and `org_locations_geog_gist_idx`. |
| **4** | **Missing dispute resolution inventory math & Zod schemas (`TDD.md` §4.3, `schemas.ts`):** Admin dispute resolution lacked explicit `committed`/`collected` formulas; `AdminVerifyOrganizationBodySchema` allowed `APPROVED` with `nactaProscribedListChecked: false`; withdraw/dispute schemas missing. | Added exact SQL math in `TDD.md` §4.3, added `.refine()` on `AdminVerifyOrganizationBodySchema`, added `WithdrawDonationBodySchema`, `OpenDisputeBodySchema`, `ResolveDisputeBodySchema`, mutual-exclusion check on `ConfirmCollectionBodySchema`, and expanded `rules.test.ts`. |
| **5** | **Cross-document drift from v1.1 -> v1.2:** `configs/reservation_policy.yaml` still had `use_skip_locked: true`; 6 files still said `ST_DWithin(location::geography)`; `DEVELOPMENT_PLAN.md` had `GET /pickup-pass`, old `(Week X)` headers, and `T-01..T-18`; `ANTIGRAVITY_MASTER_PROMPT.md` pointed to `§7` instead of `§6`; `DATABASE_SCHEMA.md` table omitted `auth_tokens`; `Makefile`/`DEPLOYMENT.md` still used `db:migrate && db:init` instead of `db:setup`; `PRD.md` UC-02 still said "warning". | Synchronized every doc, YAML config, skill, `Makefile`, and `scripts/check_consistency.mjs` without breaking `pnpm-lock.yaml` or `0000_marvelous_rictor.sql`. |

---

# Earlier Review: v1.2 (solo rebuild)

**Date:** 2026-12-28 | Verdict: the v1.1 design is a sound base for a rebuild. It had real bugs, fixed below.

## Reproduced by running it
| # | v1.1 problem | Fix |
| :-: | :--- | :--- |
| 1 | TDD sequence let one NGO take 8 holds against a cap of 3 | Lock recipient organisation before counting |
| 2 | Schema contracts accepted expired listings, future `preparedAt`, quantity 0.0001 | Validation added, with tests |
| 3 | Locations stored with SRID 0 (migration drops it) | Column type enforced in SQL |
| 4 | `db:migrate` fails on an empty database (PostGIS not yet enabled); CI never ran it | `pnpm db:setup`; CI uses it; first migration committed |
| 5 | Unit test scripts were placeholders, so the gate passed without testing anything | Real contract tests (others still to be written per ticket) |

## Found by reading the design (fixed in the docs; tests T-20 to T-24 to be written with the code)
Accepted no-shows never released stock; a silent NGO left a handover open for ever; the expiry sweep broke the
lock order; idempotency locked a row that did not exist yet; exact distances revealed hidden addresses; viewing
the pickup pass replaced the PIN; no storage for refresh or reset tokens; withdrawal with open reservations was
undefined; the plan needed admin approval and expiry before it built them; 15% rule warned instead of blocked.

## Changed for one developer
Supabase auth adapter deferred. Plan re-ordered. Node 24. zod 4.

## Kept
NestJS, Next.js, PostGIS, Drizzle, MinIO, worker and outbox, two-party handover, compliance pack, AI boundary.

## Still open
- `pnpm audit` reports 2 advisories in development tooling (esbuild, via drizzle-kit).
- TypeScript stays on 5.9 and pnpm on 10 although newer majors exist; upgrade deliberately, later.
- The apps (`apps/api`, `web`, `worker`) are not written yet. Legal points need a lawyer's confirmation.

---
# Earlier history: v1.0 to v1.1
## 1. Strengths Preserved from v1.0 Blueprint
- Modular monolith (`Next.js + NestJS + PostgreSQL/PostGIS`) over premature microservices.
- PostgreSQL as single source of truth with `SELECT ... FOR UPDATE`, `CHECK` constraints, and synchronous API deadline enforcement.
- Separate `food_expiry_at` and `collection_deadline` columns, transactional outbox, unit integrity, completed-only impact analytics, and strict rejection of AI food-safety certification.
- Accurate primary-source reading of the Punjab Food Authority (Disposal of Excess Food) Regulations, 2019.

## 2. Critical Gaps Fixed in v1.1 Scaffold

| # | v1.0 Gap Identified | v1.1 Engineering Fix Applied |
| :---: | :--- | :--- |
| **1** | Email-only MVP notifications too slow for late-night Pakistan kitchens/NGOs | Added free **PWA Web Push (VAPID)** alongside In-App + Email in `apps/worker` outbox (`ADR-014`). |
| **2** | Drizzle ORM + PostGIS `geography(Point, 4326)` causes `drizzle-kit` quoting/drop issues | Switched to native Drizzle `geometry(Point, 4326)` + functional GiST index on `(location::geography)` + `extensionsFilters: ["postgis"]` (`ADR-009`). |
| **3** | Heavy Supabase coupling (including Beta Supabase Cron) hurt OSS self-hosting | Added hexagonal `AuthProvider` (`local_jwt` + `supabase`), S3 `StorageProvider` (`MinIO`/`R2`/`S3`), and portable `apps/worker` (`ADR-005`, `ADR-008`). |
| **4** | Uncapped immediate holds risked NGO stock-starvation griefing; partial-collection remainder was undecided | Added dynamic hold cap `MIN(15m, 25%)`, max `3` pending holds/NGO, `autoAcceptVerifiedNgos`, and explicit partial-collection reconciliation (`ADR-004`). |
| **5** | Two-party QR assumed NGO driver had an org login and dim kitchens wouldn't fail QR scans | Added dedicated `collection_tokens` table with **Delegated Pickup Pass (QR + 6-digit fallback PIN)** and 5-attempt lockout (`ADR-007`). |
| **6** | Missing Punjab Charity Commission (PCC), NACTA screening, and PECA vs. Draft PDPB legal distinction | Encoded modular `pk-punjab` compliance pack (`configs/compliance_punjab.yaml`) with separate `pcc_registration_number`, mandatory audited `nactaProscribedListChecked`, and honest non-enacted PDPB posture (`ADR-011`). |
| **7** | Lock ordering not specified between `donations` and `reservations`; 2 GiB VM risked OOM during builds | Enforced strict lock order (`donations` -> `reservations`, `ADR-002`), `locked_until` outbox visibility timeout, GHCR CI image builds, and 4 GiB pilot VM baseline. |
| **8** | No executable contracts, configs, or AI coding agent scaffold | Shipped `packages/contracts`, `configs/*.yaml`, `database/drizzle/schema.ts`, `AGENTS.md`, `.agents/rules/`, `.agents/skills/`, and `scripts/check_consistency.mjs`. |
