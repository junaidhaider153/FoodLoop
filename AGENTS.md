# AGENTS.md — FoodLoop Engineering Constitution

Always-on rules for every AI coding agent (Google Antigravity, Claude Code, Cursor, Codex) and human developer. Intentionally has NO YAML frontmatter so Antigravity loads it globally; keep under 24 KB. Phase workflows live in `.agents/skills/<name>/SKILL.md` (invoke `/bootstrap`, `/phase-0-concurrency-poc`, `/phase-1-core-mvp`, ...).

**FoodLoop** = open-source, concurrency-safe, location-aware food waste rescue and donation coordination platform connecting verified food businesses (donors) with verified NGOs/welfare organizations (recipients), starting in Punjab, Pakistan.

## 0. Read Order & Conflict Precedence

Read before modifying code:
`AGENTS.md` -> `.agents/rules/*.md` -> `configs/*.yaml` -> phase-specific sections of `docs/TRD.md`, `docs/TDD.md`, `docs/DATABASE_SCHEMA.md`, and `docs/API_DOCUMENTATION.md`.

One developer. Work **one ticket at a time** from `docs/DEVELOPMENT_PLAN.md`, in the order listed. Write code fresh: do not copy from any earlier prototype (`docs/LESSONS_FROM_PROTOTYPE.md`). Present a concise implementation plan before editing across multiple packages. Never install unapproved dependencies or silently widen MVP scope.

**Conflict Precedence (higher always wins; verify via `node scripts/check_consistency.mjs`):**
1. `AGENTS.md` + `.agents/rules/*.md` (non-negotiable concurrency, food-safety, compliance, privacy, and AI boundaries)
2. `configs/reservation_policy.yaml`, `configs/geospatial.yaml`, `configs/compliance_punjab.yaml`, `configs/agent.yaml` (executable policy single source of truth)
3. `database/drizzle/schema.ts`, `database/sql/001_postgis_and_invariants.sql`, `packages/contracts/src/*.ts` (authoritative data, state-machine, and wire contracts)
4. `docs/TRD.md`, `docs/TDD.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md` (technical architecture & interface specs)
5. `docs/SRS.md`, `docs/PRD.md`, `docs/ROADMAP.md`, `docs/DEVELOPMENT_PLAN.md` (requirements & delivery roadmap)

## 1. Non-Negotiable Architecture, Concurrency & Compliance Invariants

1. **PostgreSQL Is the Single Source of Truth (ADR-001):**
   - Frontend views, map markers, Web Push alerts, or cached counts NEVER authorize inventory availability.
   - All quantity mutations MUST execute inside a PostgreSQL transaction with `SELECT ... FOR UPDATE`, `lock_timeout = '3s'`, and `statement_timeout = '5s'`.
   - Core database invariant enforced by `CHECK` constraints: `0 <= collected_quantity <= committed_quantity <= total_quantity`.
2. **Strict Lock Ordering to Prevent Deadlocks (ADR-002):**
   - Any transaction touching both `donations` and `reservations` MUST lock the parent `donations` row FIRST, then the `reservations` row(s). On create, lock the recipient `organizations` row before both, so the hold cap holds under parallel requests. Cap 3 pending holds and 5 open reservations per NGO. Disputes open only after the donor confirms handover. Accepted no-shows are released after the collection deadline.
3. **Synchronous Deadline Enforcement + Idempotent Expiry (ADR-003):**
   - Every reservation creation and acceptance transaction MUST check `food_expiry_at > statement_timestamp() AND collection_deadline > statement_timestamp()` inside SQL (never `NOW()` after a lock wait, ADR-025). Accept also requires an unexpired hold. Never rely solely on background cron sweeps.
   - `food_expiry_at` (product safety limit) and `collection_deadline` (latest pickup window) are separate columns; `collection_deadline <= food_expiry_at`.
4. **Reservation Hold Ceiling & Partial Collection Reconciliation (ADR-004):**
   - `REQUESTED` immediately holds inventory with `hold_expires_at = NOW() + LEAST(15 minutes, (collection_deadline - NOW()) * 0.25)`.
   - Max active `REQUESTED` holds per recipient org = `3` (configured in `configs/reservation_policy.yaml`).
   - Partial collection reconciliation: if reserved `Q_res` and actually collected `Q_col < Q_res`, then `collected_quantity += Q_col` and `committed_quantity -= (Q_res - Q_col)`. If `collection_deadline > NOW()`, remainder returns to available stock; otherwise an audit event logs `UNCOLLECTED_EXPIRED`.
5. **Transactional Outbox & Zero External Calls Inside DB Transactions (ADR-005):**
   - NEVER invoke SMTP, Resend, Web Push, S3, or any external HTTP API inside an open PostgreSQL transaction.
   - Persist `notification_outbox` and `audit_logs` rows inside the business transaction; let `apps/worker` dispatch asynchronously with `FOR UPDATE SKIP LOCKED` and `locked_until` visibility timeout.
6. **Delegated Pickup Pass (QR + 6-Digit PIN) & Two-Party Confirmation (ADR-007):**
   - Store QR tokens and 6-digit fallback PINs ONLY as HMAC-SHA256 hashes in `collection_tokens` (never raw secrets in DB or logs, never PII in QR payloads).
   - `COMPLETED` status requires donor handover confirmation first (QR/PIN), then recipient receipt confirmation. Once `donor_confirmed_handover_at` is set, cancellation and pass rotation are forbidden (`canCancelReservation()`).
7. **Zero-Cloud Portability & Hexagonal Adapters (ADR-008):**
   - Local development (`docker compose up -d`) and CI MUST run with zero external cloud accounts (Postgres+PostGIS, SeaweedFS, Mailpit, `AUTH_PROVIDER=local_jwt`). The Supabase auth adapter is deferred (ADR-015).
   - Wrap Auth (`AuthProvider`), Object Storage (`StorageProvider`), and Notification Channels (`NotificationChannel`) behind clean NestJS DI tokens.
   - If Supabase is used in production, apply deny-all RLS on domain tables so clients cannot bypass NestJS via PostgREST.
8. **PostGIS + Drizzle ORM Strategy (ADR-009):**
   - Store private `location` and write-time ~400m snapped `public_location` as `geometry(Point, 4326)` in `organization_locations` (`drizzle.config.ts` uses `extensionsFilters: ["postgis"]`; SRID 4326 enforced in `001_postgis_and_invariants.sql` before indexing).
   - Perform all public radius & distance queries ONLY on `public_location` via `ST_DWithin(public_location::geography, ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography, $radiusMeters)` (ADR-017).
9. **Location Privacy & Document Security (ADR-010):**
   - `GET /donations/nearby` MUST return fuzzed/snapped coordinates (~400m grid) and omit exact street addresses until a reservation reaches `ACCEPTED` or `READY_FOR_PICKUP`.
   - Verification documents live in a private bucket (`S3_BUCKET_PRIVATE_DOCS`), validated via magic bytes, served only via <=5-minute signed URLs, and every admin view writes an `audit_logs` row.
10. **Pakistan / Punjab Regulatory Honesty (ADR-011):**
    - UI labels use "Food Donor" and "Recipient Organization"; PFA Schedule I/II exports map to statutory terms ("Food Operator" and "Donor Organization").
    - Admin verification captures separate typed fields for **PFA License**, **Punjab Charity Commission (PCC)** registration, and an audited **NACTA** proscribed-list check.
    - A platform "Verified" badge NEVER claims PFA endorsement or food-safety inspection. Never claim Pakistan's draft Personal Data Protection Bill (PDPB) is enacted law; follow **PECA** data minimization.
11. **Zero AI Food-Safety Decisions & Phase 4 AI Gate (ADR-012):**
    - `configs/agent.yaml` MUST keep `post_mvp_ai_assistant.enabled: false` through Phases 0–3. Zero LLM calls in MVP.
    - Even in Phase 4, AI NEVER certifies food safety, edibility, allergen absence, or compliance. All AI drafting tools require explicit human confirmation before database writes.
12. **Unit Integrity & Completed-Only Impact Metrics (ADR-013):**
    - Quantities use `NUMERIC(12,3)` with controlled units (`kg`, `portion`, `pack`, `box`, `tray`, `litre`). NEVER sum incompatible units into a single metric.
    - Primary rescued-food analytics count ONLY `collected_quantity` from `COMPLETED` reservations.

13. **Current Trust Status (ADR-024):** Publish, discovery, reserve, accept and pickup-pass paths require the involved organisations to be `APPROVED` and unexpired *now*. Suspension cancels open activity (TDD §9).
14. **Uploads via API (ADR-021):** No pre-signed uploads. Buckets are private; downloads use signed URLs.

## 2. Engineering Standards

- **TypeScript Strict Mode:** No `any` unless strictly justified and isolated. All API payloads validated via `@foodloop/contracts` Zod schemas.
- **Pure State Machine:** All donation and reservation transitions MUST pass through `packages/contracts/src/state-machine.ts`. Never scatter ad-hoc status string updates across services.
- **No Unverified Claims:** Never hardcode or fabricate latency, throughput, CO2-equivalent savings, or model accuracy numbers in code, UI, or docs.
- **Quality Gate:** Before finishing any ticket, run `pnpm run gate` (and `pnpm run test:concurrency` for any reservation/expiry/org-status/schema change). A SKIPPED suite is not a pass.
- **Pilot Scope:** P1 items (photos, map, camera scanner, dashboard, invites) are not built unless the active ticket is in §5 of the development plan.

## 3. Repository Map

- `apps/web` — Next.js 16 frontend (App Router, Tailwind v4, `next-intl`, PWA Web Push; Leaflet after pilot)
- `apps/api` — NestJS 12 modular monolith REST API (`/api/v1`)
- `apps/worker` — Outbox notification dispatcher + idempotent expiry sweep worker
- `packages/contracts` — Shared Zod schemas, enums, pure state machine, PFA 15% shelf-life helper
- `database/` — Drizzle schema (`database/drizzle/schema.ts`) + PostGIS/invariant SQL (`database/sql/`)
- `configs/` — Executable YAML policies (`reservation_policy.yaml`, `geospatial.yaml`, `compliance_punjab.yaml`, `agent.yaml`)
- `docs/` — Complete PRD, TRD, TDD, SRS, Roadmap, Development Plan, API, DB, Testing, Deployment, AI specs
