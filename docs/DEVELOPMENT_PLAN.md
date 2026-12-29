# Development Plan & Ticket Backlog — FoodLoop (Solo Developer)

**Document Version:** 1.5 | **Date:** 2026-12-29
**Workflow:** one ticket -> fresh Antigravity chat -> `/plan` + the prompt in §7 -> review the plan -> implement -> `pnpm run gate` (+ DB suites) -> commit with `[T#.#]`.

Work in the order of the rows below. Ticket numbers are stable IDs, not the order.
The schema, shared contracts, their tests and `pnpm db:setup` already work.

**Definition of done (every ticket):** exit criteria met with a test that would fail without the change; `pnpm run gate` passes; `pnpm run test:concurrency` passes if reservations, expiry, org status or schema changed; docs updated if behaviour differs from them.

---

## 0. Before and during Phase 0 — no code (`docs/RISKS_AND_VALIDATION.md`)

| Ticket | Steps | Done When |
| :--- | :--- | :--- |
| **V0.1** | Interview 3 food donors and 3 welfare organisations. Ask who holds a PFA licence and PCC registration, when surplus appears, how they arrange pickup today | Answers written down; at least 2 donors and 2 NGOs willing to pilot, or the pilot plan is revised |
| **V0.2** | Ask PFA (or a lawyer) about licence requirements and get the Schedule I/II layouts from the gazette | Required export columns confirmed before T3.4 |

V0 does not block Phase 0. Do not start Phase 1 UI without V0.1.

## 1. Phase 0 — Scaffold & Concurrency Proof (Gate G0) · `/bootstrap`, `/phase-0-concurrency-poc`

| Ticket | Implementation Steps | Exit Criteria (Done When) |
| :--- | :--- | :--- |
| **T0.0** | `/bootstrap`: Node 24, pnpm, `docker compose up -d postgres s3 mailpit`, `.env`, consistency check, initial commit | Gate passes; all three services running |
| **T0.1** | Scaffold `apps/api` (NestJS 12: `/health/live`, `/health/ready`, Swagger), `apps/worker` (NestJS standalone), `apps/web` (Next.js 16, Tailwind v4, `next-intl`; rewrite `/api/*` to the API so there is one origin). Real ESLint config (replace the placeholder). Vitest for NestJS with `unplugin-swc` (decorator metadata). Test helper that creates/uses `TEST_DATABASE_URL` and refuses non-local hosts; seed refuses non-local too | `pnpm run gate` and `pnpm run build` pass; a test proves the remote-host refusal |
| **T0.2** | Review `0000_marvelous_rictor.sql`; run `pnpm db:setup` twice on an empty database | 17 tables, `CHECK` constraints, SRID 4326, public GiST index, append-only triggers verified (T-23) |
| **T0.3** | Extend contract tests to every state transition, shelf-life boundary (exactly 15%), hold expiry and fuzzing | All branches of `state-machine.ts` and `compliance.ts` covered |
| **T0.4** | `ReservationEngineService` in `apps/api/src/modules/reservations`: `create`, `accept`, `cancel`, `expireHold` per TDD §2–3, including org-status checks, `statement_timestamp()`, lock-error mapping. Service layer only (actor and org IDs passed in; HTTP auth arrives in T1.7) | Allocates partial quantities; returns the documented error codes |
| **T0.5** | `tests/concurrency/reservation-race.spec.ts`: 50 parallel requests from 50 NGOs, 30+40+30+10, idempotency storm, one NGO x 8 listings, accept vs cancel vs expire, expired listing, expired hold, lock wait across a deadline. Fill `reports/phase0_concurrency_poc.md` | **GATE G0:** T-33 passes, zero over-allocation, zero deadlocks, deterministic conflicts, suite is not skipped |

## 2. Phase 1 — Identity, Verification, Listings, Reservations (Gate G1) · `/phase-1-core-mvp`

| Ticket | Implementation Steps | Exit Criteria (Done When) |
| :--- | :--- | :--- |
| **T1.1** | `local_jwt` `AuthProvider` (Argon2id, access/refresh, logout, reset, email verification; TDD §7), guards that load user/membership/org status from the DB, rate limits (TRD NFR-02). Small `EmailProvider` (SMTP) used directly after commit for auth mails. `pnpm admin:create` script (first admin; no public route) | Suspended users get `403`; links single-use; mail visible in Mailpit; admin can be created on an empty DB |
| **T1.2** | `StorageProvider` (S3 API): multipart upload **through the API**, 5 MB cap, magic-byte check, SHA-256, private bucket, signed download URL <= 300 s | Spoofed MIME rejected; anonymous GET returns 403; URL expires; CI gains `s3` and `mailpit` services |
| **T1.3** | Organisation onboarding API: create, `GET /organizations/me`, update, document upload, submit/resubmit. Enforce required fields per `compliance_punjab.yaml`. One user per organisation in the pilot UI | Org reaches `UNDER_REVIEW`; missing PCC/PFA number rejected; rejected org can resubmit |
| **T3.1** | Admin API: queue, decision (NACTA mandatory; for NGOs also require the PCC check; confirm documents were reviewed), suspend (runs TDD §9), audited document URL, audit log list | Every view and decision audited |
| **T3.2** | Admin UI, **queue part only**: review, preview, approve/reject/suspend | Admin can approve a submitted org end to end |
| **T1.4** | Auth screens + onboarding wizard (map pin picker or "use my location", document upload) | Works at 360 px width |
| **T1.5** | Listings API: create draft, patch, publish (revalidate everything), withdraw, `GET /donations/mine`, `GET /categories` | `403 ORG_NOT_VERIFIED` for unapproved/expired orgs; 15% rule blocks at publish time |
| **T1.6** | 45-second mobile listing UI + "My listings" + "Repeat last listing" | Timed on a real budget Android phone: under 45 s |
| **T1.7** | Reservation HTTP endpoints: create, list, detail, accept, decline, ready, cancel; auto-accept | Every legal and illegal transition tested; BOLA tests for both parties |
| **T2.7** | Worker expiry sweep (TDD §5.1) + idempotency-key cleanup | Double sweep releases once (T-10, T-20, T-31) |
| **T1.8** | Donor requests UI, NGO my-reservations UI, synthetic demo seed (approved donor, 3 NGOs, listings) | 100-portion flow with 3 NGOs works in the browser |
| **T1.9** | Walking-skeleton deploy to the VM (`docs/DEPLOYMENT.md`): Dockerfiles, GHCR, Caddy TLS, migrate container. Staging data only | **GATE G1:** flow works on a real phone over HTTPS |

## 3. Phase 2 — Discovery, Handover, Notifications (Gate G2) · `/phase-2-geo-handover-outbox`

| Ticket | Implementation Steps | Exit Criteria (Done When) |
| :--- | :--- | :--- |
| **T2.1** | `GET /donations/nearby` (TDD §6): public location only, approved donors only, filters, `pageSize <= 50` | T-17, T-22, T-27 pass |
| **T2.2** | NGO discovery **list** sorted by distance/deadline, reserve sheet with `Idempotency-Key` kept for retries | Reserve works on a phone; a retry after network loss creates one reservation |
| **T2.3** | Pickup pass, donor confirm (QR token or PIN), recipient confirm, partial reconciliation, open dispute (TDD §4) | T-13, T-14, T-15, T-25, T-34, T-35 pass |
| **T2.4** | Pass screen (large PIN, QR, share to WhatsApp) and donor **PIN keypad** + receipt confirmation | Driver without an account completes a pickup |
| **T2.5** | In-app inbox, push subscription API, event enqueue (TDD §5.3) | Each critical event writes rows atomically with its change |
| **T2.6** | Outbox dispatcher (email + Web Push), backoff, dead letter, heartbeat ping, service worker | SMTP outage does not fail a reservation (T-16); push arrives on Android |
| **T2.8** | Playwright: publish -> discover -> reserve -> accept -> PIN -> confirm | **GATE G2:** passes in CI |

## 4. Phase 3 — Pilot Hardening (Gate G3) · `/phase-3-compliance-analytics`

| Ticket | Implementation Steps | Exit Criteria (Done When) |
| :--- | :--- | :--- |
| **T3.3** | Admin dispute resolution API and UI (TDD §4.3) | Both outcomes keep invariants; events immutable |
| **T3.4** | Schedule I/II CSV with `from`/`to` range (quarter presets) and completed-only totals per unit | Columns match the confirmed config (V0.2); CSV formula injection neutralised |
| **T3.5** | `tests/integration/security.spec.ts` | All of T-01 to T-37 pass |
| **T3.6** | Short k6 spike on reserve and nearby; record p50/p95 | Report in `reports/`; zero invariant violations |
| **T3.7** | Production hardening: nightly off-site `pg_dump`, restore drill, uptime + heartbeat alerts, log rotation, firewall | Restore into a clean container verified |
| **T3.8** | Document retention purge job; `pnpm admin:erase-user` (TDD §7); privacy/terms pages; real security contact | **GATE G3 (PILOT READY):** all above done, lawyer review requested |

## 5. After the pilot starts (P1, pick by user feedback)

| Ticket | Work |
| :--- | :--- |
| **T5.1** | Donation photos (API upload, `sharp` re-encode strips EXIF GPS, signed URLs) |
| **T5.2** | Leaflet map view of fuzzed areas, using `maplibre-gl` and `@maplibre/maplibre-gl-leaflet` for the vector style. Test on a budget phone; if too heavy, switch to a raster tile URL |
| **T5.3** | Camera QR scanner for donors |
| **T5.4** | Impact dashboard |
| **T5.5** | Organisation member invites |

## 6. Phase 4 — AI Assistant (only after Gate G3) · `/phase-4-ai-assistant`

| Ticket | Implementation Steps | Exit Criteria (Done When) |
| :--- | :--- | :--- |
| **T4.1** | Vercel AI SDK behind `configs/agent.yaml` flag, read-only tools, PII scrubber | No effect when disabled |
| **T4.2** | Urdu / Roman Urdu / English draft extraction with mandatory human review; evaluation set | Extraction measured; nothing auto-publishes |
| **T4.3** | Expiry-risk suggestions with deterministic fallback | Works with the provider down |
| **T4.4** | Urdu RTL catalogue + WhatsApp adapter (move earlier if V0.1 shows users need Urdu) | RTL renders cleanly |

---

## 7. Per-Ticket Prompt Template

```text
/plan Work strictly on ticket [T#.#] from docs/DEVELOPMENT_PLAN.md.
1. Read the ticket, then only the sections of docs/TDD.md and docs/API_DOCUMENTATION.md it touches.
2. List the files you will create or edit, the invariants you must preserve, and the tests you will add.
3. Wait for my approval before editing.
4. After implementation run `pnpm run gate` (and `pnpm run test:concurrency` if reservations,
   expiry, org status or schema changed) and report the exact output. Do not widen scope.
```
