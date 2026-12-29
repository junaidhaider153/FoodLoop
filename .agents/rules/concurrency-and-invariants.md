---
trigger: always_on
description: "PostgreSQL single source of truth, row-level locking, lock ordering, hold ceilings, and partial collection invariants (ADR-001 to ADR-005)."
---
# Concurrency, Inventory & Outbox Rules

1. **Database Authority (ADR-001):** All quantity checks and allocations MUST run inside PostgreSQL transactions using `SELECT ... FOR UPDATE`, `lock_timeout = '3s'`, and `statement_timeout = '5s'`. Enforce `0 <= collected_quantity <= committed_quantity <= total_quantity`.
2. **Deadlock Prevention (ADR-002):** Whenever locking both tables, ALWAYS lock `donations` first, then `reservations`. On create, lock the recipient `organizations` row before both (hold cap). The sweep never locks reservations first.
3. **Synchronous Deadline Guard (ADR-003):** Every reservation create/accept query MUST assert both deadlines against `statement_timestamp()` (not `NOW()`) inside SQL, and check current organisation approval—never rely solely on the expiry worker.
4. **Idempotency & Release Once:** Reservation creation requires `Idempotency-Key` checked in `idempotency_keys` (return `422` on payload mismatch). Allocation release MUST check and flip `allocation_released = true` atomically so cancelled/expired holds never release stock twice.
5. **Zero External I/O in Transactions (ADR-005):** Never call SMTP, Resend, Web Push, or S3 inside a DB transaction. Write to `notification_outbox` inside the transaction and dispatch via `apps/worker`.
