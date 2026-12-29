# Architecture Decision Log (ADRs) — FoodLoop

**Document Version:** 1.4 | **Date:** 2026-12-29  
Consolidates baseline architectural decisions and audit upgrades from v1.0 Research Blueprint -> v1.1 Development-Ready Scaffold.

| ADR | Decision | Status | Rationale & Revisit Trigger |
| :--- | :--- | :---: | :--- |
| **ADR-001** | **PostgreSQL Single Source of Truth + Pessimistic Row Locking (`SELECT ... FOR UPDATE`)** with `CHECK (0 <= collected <= committed <= total)` | **Non-negotiable** | Prevents race conditions on hot bulk donations where optimistic locking causes heavy retry storms. |
| **ADR-002** | **Strict Lock Ordering (`donations` first, then `reservations`)** with `lock_timeout = 3s` and `statement_timeout = 5s` | **Non-negotiable** | Eliminates deadlocks between concurrent reservation creates, donor accepts, NGO cancels, and expiry sweeps. |
| **ADR-003** | **Separate `food_expiry_at` vs `collection_deadline` + Synchronous SQL Enforcement** | **Non-negotiable** | Food safety limit differs from pickup cutoff; API rejects expired requests even if background worker pauses. |
| **ADR-004** | **Immediate Short Hold on `REQUESTED`** capped at `MIN(15m, 25% of remaining window)`, max `3` pending holds/NGO, optional `autoAcceptVerifiedNgos`, and explicit **Partial-Collection Remainder Release** | Accepted v1.1 | Prevents griefing/stock starvation while avoiding race-at-approval UX failures; keeps `committed_quantity` exact on under-collection. |
| **ADR-005** | **Transactional Outbox + Dedicated `apps/worker` (`FOR UPDATE SKIP LOCKED` + `locked_until`)** | Accepted v1.1 | Guarantees business commits never fail due to email/push outages; avoids Supabase Cron Beta lock-in and avoids Redis in MVP. |
| **ADR-006** | **Modular Monolith (`NestJS 12`) + Single Worker; Defer Microservices, Redis, Socket.IO & Kubernetes** | Accepted v1.0 | Optimal velocity and debuggability for a single developer. Revisit Redis/BullMQ only when measured worker queue lag justifies it. |
| **ADR-007** | **Delegated Pickup Pass (Opaque 256-bit QR Hash + 6-Digit Fallback PIN Hash) in dedicated `collection_tokens` table** | Accepted v1.1 | Solves real-world Pakistani NGO driver workflow (no org login required) and dim-kitchen QR scan failures while maintaining two-party verification. |
| **ADR-008** | **Zero-Cloud Portability via Hexagonal Adapters (`AuthProvider`, `StorageProvider`, `NotificationChannel`)** | Accepted v1.1 | Enables `docker compose up -d` local dev/CI/self-hosting with Postgres+local S3+Mailpit while allowing Supabase/R2/Resend in production. Deny-all RLS protects Supabase PostgREST. |
| **ADR-009** | **Drizzle ORM with Native `geometry(Point, 4326)` + Functional GiST Index on `(public_location::geography)`** | Updated v1.3 | Enforces SRID 4326 in `001_postgis_and_invariants.sql` before indexing; avoids Drizzle-Kit `geography` quoting bugs while keeping metre-accurate `ST_DWithin(public_location::geography, ...)` queries fast (`extensionsFilters: ["postgis"]`). |
| **ADR-010** | **Location Privacy (~400m Grid Fuzzing before `ACCEPTED`) + Private Signed-URL Document Storage** | **Non-negotiable** | Protects donor back-door privacy and NGO shelter locations; prevents unauthorized access to licenses/IDs (OWASP BOLA). |
| **ADR-011** | **Modular `pk-punjab` Compliance Pack (PFA 2019 Regs + PCC 2018 Act + NACTA Check + PECA Minimization)** | Accepted v1.1 | Encodes real Punjab legal requirements (separate PCC/PFA fields, NACTA audit check, 15% shelf-life block per ADR-018, honest non-enacted PDPB posture) without hardcoding Pakistan into core code. |
| **ADR-012** | **Zero AI Food-Safety Certification + Strict Phase 4 Gate (`configs/agent.yaml: enabled: false`)** | **Non-negotiable** | Visual AI cannot guarantee microbial safety; MVP ships deterministically; Phase 4 adds opt-in bilingual draft extraction under human confirmation. |
| **ADR-013** | **Unit Integrity (`NUMERIC(12,3)` + Controlled Units) & Completed-Only Impact Metrics** | **Non-negotiable** | Prevents inflated impact claims; never sums `kg` with `portion` or claims unverified CO2 savings. |
| **ADR-014** | **In-App + Email + Free PWA Web Push (VAPID) for MVP Notifications** | Accepted v1.1 | Delivers instant mobile alerts to Pakistani restaurant managers/NGOs on Android without Day-1 WhatsApp Business API approval delays or per-message costs. |
| **ADR-015** | **Solo scope: `local_jwt` only; Supabase auth adapter deferred** | Accepted v1.2 | Two auth paths double the security surface for one developer. |
| **ADR-016** | **Write fresh; the friend's prototype is reference only** | Accepted v1.2 | Different architecture; also avoids publishing someone else's code without permission. |
| **ADR-017** | **Discovery uses a stored snapped `public_location`** | Accepted v1.2 | Exact distances let repeated searches locate an address. |
| **ADR-018** | **15% shelf life blocks, checked at the collection deadline** | Accepted v1.2 | Replaces warn-and-attest; the regulation states a minimum. |
| **ADR-019** | **SeaweedFS for local S3 storage** | Accepted v1.4 | The MinIO community repository was archived (25 April 2026) and its images are no longer published. SeaweedFS (Apache-2.0) creates buckets on start. Application code speaks only the S3 API. |
| **ADR-020** | **Pilot on one VM: Caddy, web, api, worker, Postgres; files and backups in R2** | Accepted v1.4 | Fewest moving parts for one developer. Accepts up to 24 h data loss. Revisit (managed database) before wider launch. |
| **ADR-021** | **Uploads pass through the API** | Accepted v1.4 | Pre-signed uploads need a finalize step and cannot be trusted for size or content before processing. Files are at most 5 MB. |
| **ADR-022** | **Pilot scope: photos, map, camera scanner, dashboard, invites move to P1; weighted NGO scoring dropped** | Accepted v1.4 | None is needed to complete a rescue. |
| **ADR-023** | **In-app rows written directly; email only for account and transaction events** | Accepted v1.4 | Avoids email daily caps and duplicate inbox entries. |
| **ADR-024** | **Current organisation status is checked on every trust-sensitive path** | **Non-negotiable** | A suspended donor's food must disappear at once. |
| **ADR-025** | **`statement_timestamp()` for deadline checks in locking transactions** | **Non-negotiable** | `NOW()` is fixed at transaction start; reproduced: after a lock wait it reported a passed deadline as open. |

| **ADR-026** | **Cap 5 open reservations per NGO, besides 3 pending holds** | Accepted v1.5 | Auto-accept bypassed the pending-hold cap. Tune after the pilot. |
| **ADR-027** | **Disputes only after donor confirmation** | Accepted v1.5 | An earlier dispute froze stock with nothing handed over. |
| **ADR-028** | **Erasure by anonymisation** | Accepted v1.5 | Append-only history references users. |
