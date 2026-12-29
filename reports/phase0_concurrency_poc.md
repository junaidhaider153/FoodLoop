# Phase 0 Concurrency Proof Report — FoodLoop (Gate G0)

**Date:** 2026-12-30  
**Environment:** PostgreSQL 16.16 + PostGIS 3.5.3 (native Windows `localhost:5432`) | Node.js `v24.19.0` | `pnpm 10.28.0` | NestJS `12.8.0` | Vitest `4.1.12`  
**Base Commit SHA:** `0e3e6d1` (Phase 0 T0.1–T0.5 working tree)  
**Test Suite:** `tests/concurrency/reservation-race.spec.ts` (executed via `pnpm run test:concurrency`, zero skips)

## 1. Test Scenarios Executed

| Scenario | Concurrency | Expected Invariant | Actual Result | Pass/Fail |
| :--- | :---: | :--- | :--- | :---: |
| Schema, PostGIS SRID 4326, GiST index, `CHECK` constraints, append-only triggers (`T-23`, `T-18`) | Sequential | 17 domain tables, SRID 4326 on `location` & `public_location`, `org_locations_public_geog_idx` present, `UPDATE`/`DELETE` blocked on `audit_logs` & `collection_events` | All 17 tables, SRID 4326, GiST index, `donations_committed_lte_total` CHECK, and `foodloop_prevent_mutation` triggers enforced (671 ms) | **PASS** |
| 100 portions vs. 3 NGOs (`30, 40, 30`) + 1 NGO (`10`) & 4-way simultaneous race (`T-03`) | 3 & 4 parallel | Exact `100.000` committed on 30+40+30 with `409 INSUFFICIENT_QUANTITY` on 4th; 4-way race yields 3 fulfilled + 1× `409 INSUFFICIENT_QUANTITY`, `committed <= 100` | Exact `100.000` committed (`0` collected), 4th NGO got `409 INSUFFICIENT_QUANTITY`; 4-way race committed exact sum `<= 100` with 1× `409` (553 ms) | **PASS** |
| 100 portions vs. 50 parallel NGOs (`5–15` portions each, `T-04`) | 50 parallel | `committed_quantity <= 100`, `committed === SUM(active reservations)`, zero negative/overflow, zero deadlocks | `10` succeeded, `40` returned `409 INSUFFICIENT_QUANTITY`, `committed = 99/100`, exact row sum match, `0` deadlocks (1552 ms) | **PASS** |
| Duplicate `Idempotency-Key` retry storm (`10x` same key, `T-05`) | 10 parallel | Exactly 1 reservation created, identical `reservation.id` across all 10 responses | `1` fresh (`replayed: false`) + `9` replayed (`replayed: true`), single `reservation.id`, `committed = 25/100` (424 ms) | **PASS** |
| Same `Idempotency-Key` with altered quantity (`T-06`) & on different listing (`T-31`) | Sequential | `422 IDEMPOTENCY_PAYLOAD_MISMATCH` on altered payload; fresh `201` on different listing path | Returned `422 IDEMPOTENCY_PAYLOAD_MISMATCH` on altered quantity; fresh `201` with distinct ID on second listing (424 ms) | **PASS** |
| One NGO sends 8 parallel requests across 8 listings (`T-07`, `T-19`) | 8 parallel | Exactly 3 pending holds succeed; 5 return `409 HOLD_LIMIT_REACHED` | Exactly `3` created (`REQUESTED`), `5` returned `409 HOLD_LIMIT_REACHED` (497 ms) | **PASS** |
| One NGO sends 8 parallel requests across 8 auto-accept listings (`T-33`, ADR-026) | 8 parallel | Exactly 5 `ACCEPTED` reservations succeed; 3 return `409 HOLD_LIMIT_REACHED` | Exactly `5` created (`ACCEPTED`), `3` returned `409 HOLD_LIMIT_REACHED` (487 ms) | **PASS** |
| Simultaneous `ACCEPT` vs `CANCEL` vs `EXPIRE_HOLD` (`T-08`) + double expiry (`T-10`) | 3 & 5 parallel | Zero deadlocks, single legal terminal state, allocation released `<= 1x`, repeat `expireHold` is strict no-op | Live race settled cleanly (`ACCEPTED` or `CANCELLED`); lapsed race rejected `ACCEPT` and released stock once (`committed = 0`); repeat `expireHold` returned `{ expired: false, released: false }` with 0 duplicate outbox rows (470 ms) | **PASS** |
| Request 1s past `collection_deadline` (`T-09`), expired-hold `accept` (`T-28`), lock wait across deadline (`T-29`) | Sequential + Lock Race | `409 LISTING_EXPIRED` synchronously; `409 INVALID_STATE_TRANSITION` on expired hold; `409 LISTING_EXPIRED` after 1.6s lock wait (`statement_timestamp()`, not `NOW()`) | All three enforced synchronously without any background worker running (2014 ms) | **PASS** |
| External row lock exceeding `lock_timeout = 3s` (`T-30`) + retry with same key | Lock Contention | `503 RESOURCE_BUSY` (`retryAfterSeconds: 1`), clean rollback of idempotency claim, retry with same key succeeds (`201`) | Mapped SQLSTATE `55P03` to `503 RESOURCE_BUSY` (`Retry-After: 1`); retry with same `Idempotency-Key` committed `201` (`15` committed) (3504 ms) | **PASS** |
| Org verification/expiry (`T-02`, `T-27`) & post-handover cancel lock-in (`T-25`) | Sequential | `403 ORG_NOT_VERIFIED` for unapproved NGO; `409 INVALID_STATE_TRANSITION` for expired donor; `409 INVALID_STATE_TRANSITION` on cancel after `donor_confirmed_handover_at` | All three rejected deterministically with committed stock unchanged (423 ms) | **PASS** |

## 2. Measured Timings & Lock Behavior
- **50-way contention (`T-04`) p50 latency:** `217.4 ms`
- **50-way contention (`T-04`) p95 latency:** `229.8 ms`
- **Full 10-scenario concurrency suite wall-clock time:** `12.13 s` (Vitest total `15.10 s`)
- **Deadlocks observed in PostgreSQL (`pg_stat_database.deadlocks`):** `0` on `foodloop`, `0` on `foodloop_test`
- **Lock ordering verified:** `organizations` (`FOR NO KEY UPDATE`, on create) → `donations` (`FOR UPDATE`) → `reservations` (`FOR UPDATE`)
- **Session guards verified:** `SET LOCAL lock_timeout = '3s'`, `SET LOCAL statement_timeout = '5s'`, post-lock `statement_timestamp()` evaluation (ADR-025)

## 3. Gate G0 Decision
- [x] **GO** — Proceed to Phase 1 (`/phase-1-core-mvp`)
- [ ] **NO-GO** — Fix listed failures before writing UI
