# Phase 3 Load & Spike Test Report — FoodLoop v1.5 (Ticket T3.6)

- **Date (UTC):** `2026-12-30T10:07:07Z`
- **Target Environment:** Local Windows host · Node `v24.19.0` · NestJS 12 (`apps/api/dist/main.js`) · PostgreSQL `16.16` + PostGIS `3.5.3` (`foodloop_test` database, guarded by `assertLocalDatabaseUrl`)
- **Scripts:**
  - Canonical k6 script: [`tests/load/k6-spike.js`](../tests/load/k6-spike.js)
  - Local `foodloop_test`-guarded runner: [`scripts/run_load_spike.mjs`](../scripts/run_load_spike.mjs) (`pnpm run test:load`)

---

## 1. Test Scenarios

1. **Nearby Discovery Spike (`GET /api/v1/donations/nearby`):**
   - 25 approved NGO users firing 6 consecutive parallel waves (`150` total requests) querying PostGIS `ST_DWithin` / `ST_Distance` strictly over `public_location::geography` (15 km Lahore radius, `sort=nearest`, `pageSize=20`).
2. **Reservation Contention Spike (`POST /api/v1/donations/:id/reservations`):**
   - 25 approved NGO users firing 5 consecutive parallel waves (`125` total requests) racing for 5 published `100`-portion listings (requesting `10–20` portions each with unique `Idempotency-Key` headers).

---

## 2. Measured Results

| Scenario | Requests | Elapsed | Throughput | p50 | p95 | p99 | Max | Status Breakdown |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Nearby Discovery Spike** (`GET /donations/nearby`) | `150` | `1,067 ms` | `140.6 req/s` | `48.7 ms` | `600.7 ms` | `749.9 ms` | `786.0 ms` | `200`: **150**, `5xx`: **0** |
| **Reservation Contention Spike** (`POST /donations/:id/reservations`) | `125` | `458 ms` | `272.7 req/s` | `53.1 ms` | `192.8 ms` | `208.5 ms` | `210.9 ms` | `201`: **33**, `409`: **92**, `5xx`: **0** |

> **Note on Discovery p95:** Wave 1 cold-opens the PostgreSQL connection pool against the newly started API process; median (`p50 = 48.7 ms`) reflects steady-state PostGIS `public_location::geography` index performance.

---

## 3. Post-Spike PostgreSQL Invariant Verification

Verified directly against `foodloop_test` immediately after the contention spike completed:

| Listing | Total Portions | Committed Portions | Active Reservations | `committed == SUM(active)` | `0 <= collected <= committed <= total` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Load Spike Listing #1 | `100` | `93` | `6` | PASS | PASS |
| Load Spike Listing #2 | `100` | `99` | `7` | PASS | PASS |
| Load Spike Listing #3 | `100` | `95` | `7` | PASS | PASS |
| Load Spike Listing #4 | `100` | `96` | `7` | PASS | PASS |
| Load Spike Listing #5 | `100` | `90` | `6` | PASS | PASS |

- **Total Inventory Allocated:** `473 / 500` portions across `33` accepted holds (remaining `92` requests rejected deterministically with `409`).
- **Max Active `REQUESTED` Holds per NGO:** `2` (within the `3`-hold ceiling in `configs/reservation_policy.yaml`).
- **Invariant Violations:** `0`
- **PostgreSQL Deadlocks (`40P01`) / Unexpected `500`s:** `0`

---

## 4. Verdict

**PASS (T3.6 Complete):** Under concurrent discovery and reservation spikes, FoodLoop maintained strict row-locked inventory invariants, zero over-allocation, zero deadlocks, zero `5xx` errors, and sub-200ms `p95` write contention latency.
