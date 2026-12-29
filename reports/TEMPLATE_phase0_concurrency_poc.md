# Phase 0 Concurrency Proof Report — FoodLoop (Gate G0)

**Date:** YYYY-MM-DD  
**Environment:** PostgreSQL 16 + PostGIS 3.4 (Docker) | Node.js 24.x | NestJS 12  
**Commit SHA:** `<git rev-parse --short HEAD>`

## 1. Test Scenarios Executed

| Scenario | Concurrency | Expected Invariant | Actual Result | Pass/Fail |
| :--- | :---: | :--- | :--- | :---: |
| 100 portions vs. 3 NGOs (30, 40, 30) + 1 NGO (10) | 4 parallel | Exact 100 committed, 1x `409 Conflict` | _TBD_ | _TBD_ |
| 100 portions vs. 50 random parallel requests (5–15 each) | 50 parallel | `committed_quantity <= 100`, zero negative/overflow | _TBD_ | _TBD_ |
| Duplicate `Idempotency-Key` retry storm (10x same key) | 10 parallel | Exactly 1 reservation created, identical response | _TBD_ | _TBD_ |
| Same `Idempotency-Key` with altered quantity | Sequential | `422 IDEMPOTENCY_PAYLOAD_MISMATCH` | _TBD_ | _TBD_ |
| Simultaneous `ACCEPT` vs `CANCEL` vs `EXPIRE_HOLD` | 3 parallel | Zero deadlocks, single legal terminal state, allocation released <= 1x | _TBD_ | _TBD_ |
| Request 1 second past `collection_deadline` (worker stopped) | Sequential | `409 LISTING_EXPIRED` synchronously by API | _TBD_ | _TBD_ |
| One NGO sends 8 parallel requests across 8 listings (T-19) | 8 parallel | Exactly 3 holds succeed; 5 return `409 HOLD_LIMIT_REACHED` | _TBD_ | _TBD_ |

## 2. Measured Timings & Lock Behavior
- p50 reservation commit latency: `_TBD_ ms`
- p95 reservation commit latency: `_TBD_ ms`
- Deadlocks observed in PostgreSQL logs: `0`

## 3. Gate G0 Decision
- [ ] **GO** — Proceed to Phase 1 (`/phase-1-core-mvp`)
- [ ] **NO-GO** — Fix listed failures before writing UI
