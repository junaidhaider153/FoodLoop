# Testing & Quality Assurance Strategy — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29  
**Release Rule:** A green TypeScript build is NOT production readiness. Concurrency tests, OWASP authorization tests, expiry boundary tests, and backup restore verification are mandatory CI/release gates.

---

## 1. Testing Pyramid & Tooling

| Layer | Scope | Tooling | Execution Trigger |
| :--- | :--- | :--- | :--- |
| **Static & Drift Gate** | Doc/config/schema/skill alignment, ESLint, strict `tsc --noEmit` | `scripts/check_consistency.mjs`, ESLint, `tsc` | Every local commit + PR |
| **Unit Tests** | Pure state machine transitions, `evaluatePfaShelfLife()`, `computeHoldExpiry()`, `fuzzPublicCoordinate()`, Zod schemas | Vitest | Every local commit + PR |
| **API + DB Integration** | Controllers, NestJS guards, Drizzle transactions, PostGIS `ST_DWithin`, append-only audit triggers | Vitest + Supertest + real PostGIS container | Every PR (CI) |
| **Concurrency & Race Suite** | 50 parallel reservations, idempotency storms, accept-vs-cancel-vs-expiry deadlock checks | `tests/concurrency/reservation-race.spec.ts` | Gate G0 + Every PR touching reservations/schema |
| **Security (OWASP Top 10)** | BOLA cross-org reads, BOPLA mass assignment, MIME spoofing, PIN brute-force lockout, private doc denial, location fuzzing | `tests/integration/security.spec.ts` | Gate G3 + Every PR |
| **End-to-End (E2E)** | Full browser rescue flow (Publish -> Discover -> Reserve -> Accept -> PIN Handover -> Confirm -> CSV Export) | Playwright | Gate G2 + Release branches |
| **Load & Stress Testing** | Spike traffic on `POST /reservations` and `GET /donations/nearby` | k6 (`tests/load/`) | Gate G3 (pre-pilot) |
| **Backup & Restore Drill** | `pg_dump`/restore + S3 bucket sync recovery verification | Runbook in `docs/DEPLOYMENT.md` | Gate G3 + Monthly |

---

## 2. Mandatory Acceptance & Security Test Matrix (T-01 to T-37)

| ID | Scenario | Expected Authoritative Outcome |
| :--- | :--- | :--- |
| **T-01** | Unverified donor attempts `POST /donations/:id/publish` | `403 ORG_NOT_VERIFIED`; status stays `DRAFT` |
| **T-02** | Unverified NGO attempts `POST /donations/:id/reservations` | `403 ORG_NOT_VERIFIED`; `committed_quantity` unchanged |
| **T-03** | NGO requests 60 when only 40 remain | `409 INSUFFICIENT_QUANTITY`; DB unchanged |
| **T-04** | 50 parallel NGO requests hit a 100-portion listing simultaneously | Sum of active reservations `<= 100`, `committed_quantity <= 100`, zero PostgreSQL deadlocks |
| **T-05** | Same `Idempotency-Key` fired 10x in parallel | Exactly 1 reservation created; all 10 receive identical logical response |
| **T-06** | Same `Idempotency-Key` reused with altered `requestedQuantity` | `422 IDEMPOTENCY_PAYLOAD_MISMATCH` |
| **T-07** | NGO attempts 4th simultaneous pending `REQUESTED` hold | `409 HOLD_LIMIT_REACHED` (cap = 3) |
| **T-08** | Simultaneous `ACCEPT` (donor) vs `CANCEL` (NGO) vs `EXPIRE_HOLD` (worker) | Zero deadlocks; single legal terminal state; allocation released at most once (`allocation_released = true`) |
| **T-09** | Reservation requested 1 second past `collection_deadline` (worker stopped) | `409 LISTING_EXPIRED` enforced synchronously by SQL |
| **T-10** | Expiry worker processes same expired reservation twice | Idempotent no-op on second pass; zero double release or duplicate outbox rows |
| **T-11** | Unrelated org requests another org's private PFA/PCC document URL | `403 FORBIDDEN` |
| **T-12** | Client submits `verificationStatus: "APPROVED"` or `systemRole: "ADMIN"` | Stripped/rejected by Zod DTO (BOPLA blocked) |
| **T-13** | Donor submits expired, reused, or wrong-reservation QR/PIN; or 5 wrong PINs | `403 COLLECTION_TOKEN_INVALID`; token revoked after 5th wrong PIN |
| **T-14** | Only donor confirms handover (NGO has not confirmed receipt yet) | Reservation stays `READY_FOR_PICKUP` / pending; NOT counted in rescued analytics |
| **T-15** | Partial collection (reserved 40, both confirm 30 while listing open) | `collected_quantity += 30`, `committed_quantity -= 10` (10 return to available pool) |
| **T-16** | SMTP/Email provider offline during reservation commit | Reservation commits (`201`); `notification_outbox` retries with exponential backoff |
| **T-17** | `GET /donations/nearby` query from verified NGO | Only valid listings within radius returned; coordinates fuzzed (~400m); `exactAddress` absent |
| **T-18** | Attempt `UPDATE` or `DELETE` on `audit_logs` or `collection_events` | Blocked by PostgreSQL append-only trigger (`foodloop_prevent_mutation`) |
| **T-19** | One NGO sends 8 parallel reservations on 8 listings | Exactly 3 holds; the rest `409 HOLD_LIMIT_REACHED` |
| **T-20** | Accepted NGO never arrives | After the deadline the reservation is `EXPIRED` and stock released once |
| **T-21** | Donor confirms, NGO never does | `DISPUTED` after 24 h |
| **T-22** | Repeated nearby searches from different points | Distances computed strictly from `public_location` reveal only the snapped cell |
| **T-23** | Fresh empty database runs `pnpm db:setup` | All 17 tables exist; both location columns have SRID 4326; `org_locations_public_geog_idx` present |
| **T-24** | Donor withdraws a listing with open reservations | Open unhanded-over reservations cancelled, stock released once, NGOs notified; already handed-over reservations untouched |
| **T-25** | NGO attempts `CANCEL` or `POST /pickup-pass` after donor confirmed handover, OR confirms receipt before donor handover | All rejected with `409 INVALID_STATE_TRANSITION`; stock and pass unchanged |
| **T-26** | Admin suspends a donor with open listings and reservations | Listings withdrawn, un-handed-over reservations cancelled, stock released once |
| **T-27** | NGO searches or reserves from a suspended or verification-expired donor | Not returned by discovery; reserve rejected |
| **T-28** | Donor accepts after `hold_expires_at` while the worker is stopped | `409 INVALID_STATE_TRANSITION` |
| **T-29** | Request waits on a row lock until the deadline passes | `409 LISTING_EXPIRED` (fails if the code uses `NOW()`) |
| **T-30** | Row locked longer than `lock_timeout` | `503 RESOURCE_BUSY`; retry with the same key succeeds |
| **T-31** | Same `Idempotency-Key` used on a different listing | Treated as a new request; no cross-replay |
| **T-32** | Draft whose deadline or shelf life is no longer valid is published | Rejected; stays `DRAFT` |
| **T-33** | One NGO reserves on 8 auto-accept listings in parallel | 5 succeed, the rest `409 HOLD_LIMIT_REACHED` |
| **T-34** | Donor confirm races NGO cancel and the no-show sweep | One wins; stock released or collected exactly once |
| **T-35** | Either party disputes before donor confirmation | `409 INVALID_STATE_TRANSITION` |
| **T-36** | A rotated refresh token is reused; password is reset | All that user's sessions revoked |
| **T-37** | Operator erases a user who has history | Personal fields anonymised; events and totals unchanged |

## 3. How the database suites run
`pnpm run test:integration` and `pnpm run test:concurrency` call `scripts/run_db_tests.mjs`. They are skipped only
while the reservation module does not exist; after that an empty suite fails. A skipped run never satisfies a gate.
Use a real PostGIS database (`TEST_DATABASE_URL`), never mocks, for anything involving locks.

