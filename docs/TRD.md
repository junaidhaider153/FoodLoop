# Technical Requirements Document (TRD) — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29 | **Status:** Development-Ready Baseline  
**Single Source of Truth Configs:** `configs/reservation_policy.yaml`, `configs/geospatial.yaml`, `configs/compliance_punjab.yaml`, `configs/agent.yaml`

---

## 1. System Technical Goals

FoodLoop's primary engineering challenge is **transactional inventory consistency under concurrent contention and hard time boundaries**, not UI complexity. Every technical choice prioritizes:
1. **Correctness:** Strict ACID guarantees and DB-enforced invariants.
2. **Zero-Cloud Portability:** Open-source developers and self-hosters must run the full stack via `docker compose up -d` without vendor lock-in.
3. **Affordability for Pakistan Pilots:** Single-host cloud VM (`4 GiB RAM`, ~$24/mo) + optional managed PostgreSQL/S3 (~$49/mo total baseline).
4. **Maintainability for one developer:** Strict TypeScript monorepo, modular monolith API, shared Zod contracts, automated CI quality gates.

---

## 2. Approved Technology Stack (Verified December 2026)

| Layer | Technology & Version | Rationale | Alternatives Rejected for MVP |
| :--- | :--- | :--- | :--- |
| **Runtime & Package Manager** | Node.js 24 LTS (`.nvmrc: 24`), `pnpm >=10`, TypeScript `~5.9` strict | Unified ESM TypeScript across web, API, worker, and shared contracts | Bun (NestJS/pg native edge cases), Nx/Turborepo (unneeded overhead for 4 packages) |
| **Web Frontend** | Next.js `16.x` (App Router, React 19, Turbopack), Tailwind CSS v4, `next-intl` | SSR/App Router, responsive PWA Web Push, built-in i18n/RTL path for Urdu | SPA-only Vite (weaker SEO/public compliance pages), React Native (doubles MVP effort) |
| **Backend API** | NestJS `12.x` (`@nestjs/core >=12.7`), Modular Monolith | Structured DI, guards, pipes, OpenAPI 3.1, clear domain module isolation | Microservices (premature distributed complexity), raw Express (manual boilerplate) |
| **Background Worker** | Standalone Node/NestJS worker container (`apps/worker`) | Portable outbox dispatcher + 60s expiry sweep using `FOR UPDATE SKIP LOCKED` | Supabase Cron Beta (vendor lock-in + beta risk), BullMQ + Redis (unneeded infra in MVP) |
| **Database & Spatial Engine** | PostgreSQL `16` + PostGIS `3.4` | ACID transactions, `SELECT ... FOR UPDATE`, `CHECK` constraints, `ST_DWithin` | MongoDB/Firestore (poor relational audit & spatial reporting ergonomics) |
| **ORM & SQL Strategy** | Drizzle ORM `>=0.45.2` (older releases have a SQL-identifier injection advisory, GHSA-gpj5-g38j-94v9) + Drizzle-Kit (`extensionsFilters: ["postgis"]`) + Explicit Parameterized SQL | Typed schema/migrations + full visibility into locks and PostGIS casts | Prisma (heavier runtime, less transparent raw locking control) |
| **Auth Adapter (`AuthProvider`)** | `local_jwt` (MVP); `supabase` adapter deferred | One auth path to build and secure | Hard-coupling to Supabase Auth or Auth0 |
| **Object Storage (`StorageProvider`)** | S3-Compatible API (`@aws-sdk/client-s3`) | One codebase supports SeaweedFS (local), Cloudflare R2, AWS S3 (ADR-019) | Proprietary storage SDKs |
| **Mapping UI** | Leaflet with `maplibre-gl` + `@maplibre/maplibre-gl-leaflet` (the OpenFreeMap style is vector tiles), configurable style URL (`OpenFreeMap` / `MapTiler` / `Stadia`) | Lightweight on budget Android devices; spatial filtering stays in PostGIS | Public OSM tile server (violates OSM usage policy at prod scale), Google Maps (high SKU cost) |
| **Notifications** | Transactional Outbox -> In-App DB + SMTP/Resend Email + PWA Web Push (VAPID) | Free Android alerts via Web Push + durable audit trail; email limited to account and transaction events | Socket.IO/WebSockets in MVP (at-most-once delivery risk), paid WhatsApp API on Day 1 |
| **Testing & QA** | Vitest / Jest, Supertest, Playwright, k6, PostgreSQL Test Container | Covers pure domain rules, real DB race conditions, OWASP security, and load | Mocked-only DB tests (cannot prove lock/race correctness) |

**Version policy (checked against npm on 2026-12-29):** stay on TypeScript 5.9, pnpm 10 and Vitest 4 through the pilot although newer majors exist. TypeScript 7 changes the compiler tooling that NestJS plugins rely on; upgrade deliberately, later.

---

## 3. Non-Functional Technical Requirements (NFRs)

### NFR-01: Consistency & Concurrency
- All reservation mutations execute inside `READ COMMITTED` transactions with explicit row locking (`SELECT ... FOR UPDATE`), `SET LOCAL lock_timeout = '3s'`, and `SET LOCAL statement_timeout = '5s'`.
- Lock acquisition order is strictly `organizations` (recipient, on create) -> `donations` -> `reservations` (ADR-002; eliminates deadlocks and enforces the 3-hold cap atomically).
- Database `CHECK` constraints enforce `0 <= collected_quantity <= committed_quantity <= total_quantity`, `collection_deadline <= food_expiry_at`, and `prepared_at < food_expiry_at`.
- Time checks inside locking transactions use `statement_timestamp()`, not `NOW()` (ADR-025). Lock errors return `503 RESOURCE_BUSY`.
- Every `POST /donations/:id/reservations` requires an `Idempotency-Key` header persisted in `idempotency_keys` (24-hour TTL; `422` on payload hash mismatch).

### NFR-02: Security & OWASP API Top 10 Compliance
- **Authentication:** All protected routes validate Bearer JWTs server-side via `AuthProvider`. If deployed on Supabase, deny-all RLS policies MUST block direct PostgREST table access.
- **Authorization:** Every endpoint enforces system role + active `organization_members` membership + `organizations.verification_status === 'APPROVED'` + resource ownership (anti-BOLA).
- **Input Hygiene:** Strict Zod validation pipes strip unknown fields (anti-BOPLA / mass assignment).
- **Rate Limiting (starting values):** login 5/min per account+IP; register 5/hour/IP; password forgot 3/hour/account; reservation create 20/min per organisation; nearby 60/min/user; PIN 5 attempts per token. Do not limit authenticated users by IP alone: mobile carriers share addresses. In-memory counters are fine for one API instance.
- **Browser session:** `refresh` and `logout` verify `Origin` equals `WEB_ORIGIN`; the refresh cookie is `Secure` in production.
- **Secrets:** production start-up fails if any secret still begins with `replace-with`.
- **File Uploads:** Magic-byte validation (`file-type`), strict allowlist (`image/jpeg`, `image/png`, `image/webp` for food; `+ application/pdf` for private docs), max 5 MB per file, uploads streamed through the API, `sharp` re-encoding for food photos (P1), all buckets private with signed URLs (`<= 300s` TTL).

### NFR-03: Reliability & Background Processing
- Deadline enforcement NEVER depends on background workers; SQL comparing both deadlines with `statement_timestamp()` enforces deadlines synchronously.
- Outbox worker claims batches via `FOR UPDATE SKIP LOCKED` with a `120s` `locked_until` visibility timeout so crashed workers never leave rows stuck in `PROCESSING`.
- Exponential backoff (`15s, 30s, 60s, 120s, 240s`) up to 5 attempts before transitioning to `DEAD_LETTER` and alerting ops.

### NFR-04: Observability & Auditability
- Structured JSON logs (`pino`) with `correlationId` (`X-Request-Id`) propagated across API, DB audit logs, and worker jobs.
- Sensitive fields (`password`, `authorization`, `qrToken`, `fallbackPin`, `cookie`) strictly redacted in logger config.
- Append-only database triggers prevent `UPDATE` or `DELETE` on `audit_logs` and `collection_events`.
- Health endpoints: `GET /api/v1/health/live` (process liveness) and `GET /api/v1/health/ready` (Postgres + S3 reachability). The worker pings a heartbeat URL after each sweep.

### NFR-05: Accessibility, Localization & Timezones
- Persist all timestamps in UTC (`TIMESTAMPTZ`); render in `Asia/Karachi` (`PKT`, UTC+5) by default.
- All UI copy routed through `next-intl` message catalogs so Urdu (`ur`, RTL) can be enabled cleanly without refactoring components.
- WCAG 2.1 AA contrast, keyboard navigation, and 44x44px minimum mobile touch targets.

### NFR-06: Recoverability
- Daily automated PostgreSQL backups (`pg_dump` or Supabase Pro 7-day daily backups) + independent object-storage bucket sync/versioning.
- Documented restore drill executed and verified prior to pilot launch (Gate G3).
