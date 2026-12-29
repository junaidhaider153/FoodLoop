# Technical Design Document (TDD) — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29 | **Status:** Development-Ready Blueprint  
**Covers:** Internal module design, exact SQL locking transactions, state machines, delegated QR+PIN protocol, partial-collection reconciliation, outbox & expiry worker algorithms.

---

## 1. Modular Monolith Structure (`apps/api/src/modules/`)

Each domain module owns its controller, service, repository, and unit tests. Cross-module communication uses explicit exported NestJS providers—never direct imports of another module's internal repository.

| Module | Responsibilities | Primary Tables Owned |
| :--- | :--- | :--- |
| `auth` | `AuthProvider` (`local_jwt` in MVP; Supabase adapter deferred per ADR-015), guards, `/auth/*`, `/users/me` | `user_profiles`, `auth_tokens` |
| `organizations` | Donor/NGO onboarding, members, primary branch `organization_locations` | `organizations`, `organization_members`, `organization_locations` |
| `verification` | Private document uploads, magic-byte validation, admin PFA/PCC/NACTA queue | `verification_documents` |
| `donations` | Listing CRUD, publish/withdraw, PFA 15% shelf-life check, photo EXIF strip | `donations`, `donation_images`, `food_categories` |
| `discovery` | PostGIS `ST_DWithin` radius search, ~400m coordinate fuzzing, deterministic match scoring | Reads `donations`, `organization_locations` |
| `reservations` | Transactional locking engine, idempotency, holds, donor accept/decline, cancel | `reservations`, `idempotency_keys` |
| `collections` | Delegated QR+PIN token issuance/verification, two-party confirmation, partial reconciliation, disputes | `collection_tokens`, `collection_events` |
| `notifications` | In-app inbox, Web Push subscription registry, outbox enqueue helper | `notifications`, `notification_outbox`, `push_subscriptions` |
| `analytics` | Completed-only unit-grouped metrics, `pk-punjab` PFA Schedule I/II CSV export | Reads `donations`, `reservations`, `organizations` |
| `audit` | Append-only audit log writer (`AuditService.record(tx, ...)`) | `audit_logs` |

---

## 2. Core Algorithm 1: Concurrency-Safe Reservation Creation

**Endpoint:** `POST /api/v1/donations/:id/reservations` (Requires header `Idempotency-Key`)

### Step-by-Step Transaction Sequence
```sql
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '5s';

-- Step 0: Atomically claim the key FIRST. SELECT ... FOR UPDATE cannot lock a row that does not exist yet.
-- A parallel duplicate blocks on the unique index until the first transaction commits or rolls back.
INSERT INTO idempotency_keys (key, actor_id, endpoint, request_hash, expires_at)
VALUES ($idempotencyKey, $actorId, $endpoint, $currentHash, NOW() + interval '24 hours')
ON CONFLICT (key, actor_id, endpoint) DO NOTHING
RETURNING id;
-- $endpoint is the method plus the CONCRETE path (POST /donations/<id>/reservations), so one key
-- reused on another listing cannot replay the wrong response.

-- If rowCount === 1 -> WE own the claim; skip Step 1 and proceed directly to Step 2.
-- (If this transaction later rolls back on a 409/error, the claim row rolls back cleanly too.)

-- Step 1 (ONLY when Step 0 returned 0 rows — an earlier transaction already committed this key):
SELECT request_hash, response_status, response_body
FROM idempotency_keys
WHERE key = $idempotencyKey AND actor_id = $actorId AND endpoint = $endpoint;
-- If request_hash != $currentHash -> ROLLBACK & return 422 IDEMPOTENCY_PAYLOAD_MISMATCH.
-- If response_status IS NOT NULL -> COMMIT & replay (response_status, response_body).

-- Step 2: Enforce per-NGO active pending hold cap (anti-griefing, max = 3)
-- Lock the recipient organisation first, otherwise parallel requests all count the same number.
SELECT id, verification_status, verification_expires_at
FROM organizations WHERE id = $recipientOrgId FOR NO KEY UPDATE;
-- Reject unless APPROVED and not past verification_expires_at -> 403 ORG_NOT_VERIFIED
SELECT COUNT(*)::int AS active_holds
FROM reservations
WHERE recipient_organization_id = $recipientOrgId
  AND status = 'REQUESTED'
  AND allocation_released = false
  AND hold_expires_at > statement_timestamp();
-- If active_holds >= 3 -> ROLLBACK & return 409 HOLD_LIMIT_REACHED.
-- Auto-accepted reservations skip REQUESTED, so also cap everything still open (ADR-026):
SELECT COUNT(*)::int AS open_reservations
FROM reservations
WHERE recipient_organization_id = $recipientOrgId
  AND allocation_released = false
  AND donor_confirmed_handover_at IS NULL
  AND (status IN ('ACCEPTED', 'READY_FOR_PICKUP')
       OR (status = 'REQUESTED' AND hold_expires_at > statement_timestamp()));
-- If open_reservations >= 5 -> ROLLBACK & return 409 HOLD_LIMIT_REACHED.

-- Step 3: Lock the donation (order: recipient organisation -> donation -> reservation)
SELECT id, donor_organization_id, total_quantity, committed_quantity,
       quantity_unit, status, food_expiry_at, collection_deadline,
       auto_accept_verified_ngos
FROM donations
WHERE id = $donationId
FOR UPDATE;

-- Step 4: Validate synchronously in SQL & app.
-- Use statement_timestamp(), never NOW(): NOW() is frozen at BEGIN, so after waiting on a lock it can
-- still report a passed deadline as open (ADR-025).
-- Re-read the DONOR organisation: unless APPROVED and unexpired -> 409 INVALID_STATE_TRANSITION
-- Reject if status != 'PUBLISHED' -> 409 INVALID_STATE_TRANSITION
-- Reject if food_expiry_at <= statement_timestamp() OR collection_deadline <= statement_timestamp() -> 409 LISTING_EXPIRED
-- Reject if computeHoldExpiry(<statement time>, collection_deadline) === null (<3m left) -> 409 LISTING_EXPIRED
-- Reject if committed_quantity + $requestedQty > total_quantity -> 409 INSUFFICIENT_QUANTITY

-- Step 5: Atomic conditional update (defense-in-depth alongside FOR UPDATE + CHECK)
UPDATE donations
SET committed_quantity = committed_quantity + $requestedQty,
    updated_at = NOW()
WHERE id = $donationId
  AND status = 'PUBLISHED'
  AND food_expiry_at > statement_timestamp()
  AND collection_deadline > statement_timestamp()
  AND committed_quantity + $requestedQty <= total_quantity
RETURNING id, total_quantity, committed_quantity;
-- Assert rowCount === 1; otherwise ROLLBACK & return 409.

-- Step 6: Insert reservation (auto-accept if donor enabled auto_accept_verified_ngos)
-- status = autoAccept ? 'ACCEPTED' : 'REQUESTED'
-- hold_expires_at = autoAccept ? NULL : computeHoldExpiry(<statement time>, collection_deadline)
INSERT INTO reservations (...) VALUES (...) RETURNING *;

-- Step 7: Append collection_events, audit_logs, notification_outbox, and idempotency_keys
-- ALL inside the same transaction!
INSERT INTO collection_events (...);
INSERT INTO audit_logs (...);
INSERT INTO notification_outbox (...);
UPDATE idempotency_keys SET response_status = 201, response_body = $body
WHERE key = $idempotencyKey AND actor_id = $actorId AND endpoint = $endpoint;

COMMIT;
```
For counted units (`portion`, `pack`, `box`, `tray`) the service also rejects fractional quantities.

**Lock failures.** Map SQLSTATE `55P03` (lock timeout), `40P01` (deadlock) and `57014` (statement timeout)
to `503 RESOURCE_BUSY` with `Retry-After: 1`. The transaction rolled back, so the client retries with the same key.

**Accept** (`REQUESTED -> ACCEPTED`) locks donation then reservation and also requires
`hold_expires_at > statement_timestamp()` (an unswept, lapsed hold cannot be accepted), live deadlines,
and both organisations still `APPROVED`.

*Zero external network calls (email, push, S3) occur before `COMMIT`.*

---

## 3. Core Algorithm 2: State Transitions & Idempotent Allocation Release

All status changes pass through `packages/contracts/src/state-machine.ts`:
- **Donation States:** `DRAFT -> PUBLISHED -> WITHDRAWN | EXPIRED -> ARCHIVED`.
- **Reservation States:** `REQUESTED -> ACCEPTED -> READY_FOR_PICKUP -> COMPLETED`; terminal release states `DECLINED`, `CANCELLED`, `EXPIRED`; exception state `DISPUTED -> COMPLETED | CANCELLED`.

### Allocation Release Invariant (Decline / Cancel / Hold Expiry)
```sql
BEGIN;
SET LOCAL lock_timeout = '3s';

-- Lock parent donation FIRST (matches create order — zero deadlocks!)
SELECT id, committed_quantity FROM donations WHERE id = $donationId FOR UPDATE;

-- Lock reservation SECOND
SELECT id, status, requested_quantity, allocation_released
FROM reservations WHERE id = $reservationId FOR UPDATE;

-- Validate legal transition via assertReservationTransition(res.status, action)
-- Release stock ONLY ONCE using allocation_released guard:
IF shouldReleaseAllocation(nextStatus) AND res.allocation_released = false THEN
  UPDATE donations
  SET committed_quantity = committed_quantity - res.requested_quantity,
      updated_at = NOW()
  WHERE id = $donationId;

  UPDATE reservations
  SET status = $nextStatus, allocation_released = true, updated_at = NOW()
  WHERE id = $reservationId;
END IF;

-- Revoke any active collection_tokens for this reservation
UPDATE collection_tokens SET revoked_at = NOW()
WHERE reservation_id = $reservationId AND used_at IS NULL AND revoked_at IS NULL;

-- Insert collection_events, audit_logs, notification_outbox
COMMIT;
```

---

## 4. Core Algorithm 3: Delegated QR + 6-Digit PIN Two-Party Handover

### 4.1 Token Issuance (`POST /api/v1/reservations/:id/pickup-pass`)
Both organisations must still be `APPROVED`. A POST because it changes data: a GET that rotates the PIN would cancel the driver's code on every page refresh. The UI asks before replacing an active pass.
- Authorized ONLY for `recipientOrganizationId` members when `canIssuePickupPass(status, donorConfirmedHandoverAt)` is true (`status IN ('ACCEPTED', 'READY_FOR_PICKUP')` AND `donor_confirmed_handover_at IS NULL`).
- Inside a transaction locking `reservations`, revokes any prior unused token (`revoked_at = NOW()`) before inserting the new row (enforced by unique partial index `collection_tokens_one_active_idx`).
- Generates:
  - `rawQrToken = crypto.randomBytes(32).toString('base64url')` (opaque, zero PII)
  - `rawPin = String(crypto.randomInt(100000, 1000000))` (6 digits)
- Computes HMAC-SHA256 hashes using `COLLECTION_TOKEN_HMAC_SECRET` and inserts ONLY hashes into `collection_tokens` (`expires_at = LEAST(NOW() + interval '180 minutes', donation.collection_deadline)`).
- Returns `rawQrToken` (for QR rendering) and `rawPin` once over TLS so the NGO coordinator can show it or forward it to their driver.

### 4.2 Handover & Partial Collection Reconciliation (`POST /api/v1/reservations/:id/collection/confirm`)
**Ordering & Lock-In Invariants:**
- **Donor confirms first.** If the recipient calls `confirm` while `donor_confirmed_handover_at IS NULL`, reject with `409 INVALID_STATE_TRANSITION`.
- **No cancel after handover.** Once `donor_confirmed_handover_at IS NOT NULL`, `POST /reservations/:id/cancel` and `POST /pickup-pass` MUST return `409 INVALID_STATE_TRANSITION` (`canCancelReservation()` returns `false`), preventing an NGO from taking food and cancelling to release stock.
- **Quantity bounds:** Both donor and recipient `actualQuantity` MUST satisfy `0 < actualQuantity <= requested_quantity`, and whole numbers only for counted units (`portion`, `pack`, `box`, `tray`).

1. **Donor Confirmation (Step 1):** Donor submits `{ qrToken XOR fallbackPin, actualQuantity, notes }`.
   - Lock `donations`, then `reservations`, then the active `collection_tokens` row, and only then check anything. Without the lock, a cancel or the no-show sweep can release the stock while the donor is confirming.
   - Reject unless `status IN ('ACCEPTED','READY_FOR_PICKUP')` and `allocation_released = false` (`409`).
   - Reject if `donor_confirmed_handover_at IS NOT NULL` (`409 INVALID_STATE_TRANSITION`).
   - Backend hashes credential with HMAC-SHA256 and checks the active `collection_tokens` row (`revoked_at IS NULL AND used_at IS NULL AND expires_at > NOW()`).
   - Wrong PIN increments `failed_pin_attempts` (commit the counter first, then raise the error, or the rollback erases it); at `5`, sets `revoked_at = NOW()` and returns `403 COLLECTION_TOKEN_INVALID`.
   - Marks `collection_tokens.used_at = NOW()`, stores `reservations.donor_reported_quantity = actualQuantity`, sets `reservations.donor_confirmed_handover_at = NOW()`, and appends a `DONOR_HANDOVER` event.
2. **Recipient Confirmation (Step 2):** Recipient org submits `{ actualQuantity, notes }` (no QR/PIN).
   - Lock `donations` first, then `reservations` (ADR-002).
   - Reject if `donor_confirmed_handover_at IS NULL` or `recipient_confirmed_receipt_at IS NOT NULL` (`409`).
   - If `actualQuantity === Number(reservations.donor_reported_quantity)`:
     - `uncollected = requested_quantity - actualQuantity`.
     - `donations.collected_quantity += actualQuantity`.
     - If `uncollected > 0`:
       - `donations.committed_quantity -= uncollected` (maintains `0 <= collected <= committed <= total`!).
       - If `donation.collection_deadline <= NOW()`, append `UNCOLLECTED_EXPIRED` event; otherwise uncollected stock automatically returns to available pool.
     - Set `reservations.recipient_confirmed_receipt_at = NOW()`, `reservations.collected_quantity = actualQuantity`, transition to `COMPLETED`, append `RECIPIENT_RECEIPT` event, audit log, and outbox notifications.
   - If `actualQuantity !== Number(reservations.donor_reported_quantity)`:
     - Transition reservation to `DISPUTED`, append `DISPUTE_OPENED` event with both quantities, and notify donor, NGO, and platform admin.
   - If the recipient does not confirm within 24 hours, the expiry sweep moves the reservation to `DISPUTED` for admin review.

### 4.3 Admin Dispute Resolution Math (`PATCH /api/v1/admin/disputes/:reservationId/resolve`)
Inside a transaction locking `donations` first, then `reservations` (`status === 'DISPUTED'`):
- **`outcome = "COMPLETED"` (`RESOLVE_DISPUTE_COMPLETE`):** Requires `0 < finalQuantity <= requested_quantity` (whole number for counted units). Sets `donations.collected_quantity += finalQuantity`, `donations.committed_quantity -= (requested_quantity - finalQuantity)`, `reservations.collected_quantity = finalQuantity`, `status = 'COMPLETED'`, appends `DISPUTE_RESOLVED` event + `audit_logs` + `notification_outbox`.
- **`outcome = "CANCELLED"` (`RESOLVE_DISPUTE_CANCEL`):** If `allocation_released === false`, sets `donations.committed_quantity -= requested_quantity`, `reservations.allocation_released = true`, `status = 'CANCELLED'`, revokes any tokens, appends `DISPUTE_RESOLVED` event + `audit_logs` + `notification_outbox`.

### 4.4 Opening a dispute (`POST /api/v1/reservations/:id/disputes`)
Lock donation then reservation. Allowed only when `canOpenDispute(status, donorConfirmedHandoverAt)` is true, which
requires a donor confirmation. Before handover nothing has changed hands, so either party cancels instead. A dispute
freezes stock and the sweep skips it, so allowing it earlier would let anyone lock up food by disputing (ADR-027).

---

## 5. Core Algorithm 4: Background Workers (`apps/worker`)

### 5.1 Expiry Sweep Worker (Runs Every 60 Seconds)
The sweep reads candidate ids **without locks**, then handles each in its own transaction that locks the
donation, then the reservation, and re-checks the condition. (Locking reservations first would break ADR-002
and can deadlock against a cancel.)

| Candidate | Condition | Action |
| :--- | :--- | :--- |
| Unanswered hold | `REQUESTED` and `hold_expires_at <= NOW()` | `EXPIRE_HOLD`, release stock once |
| No-show | `ACCEPTED` or `READY_FOR_PICKUP`, `collection_deadline <= NOW()`, no donor confirmation | `EXPIRE_HOLD`, release stock once, record `NO_SHOW` event |
| Half-confirmed | donor confirmed more than 24 h ago, recipient silent | `OPEN_DISPUTE` |
| Overdue listing | `PUBLISHED` and deadline or expiry passed | `EXPIRE` listing, expire its `REQUESTED` holds |
| Old idempotency keys | `expires_at <= NOW()` | delete in batches |

After a successful pass the worker pings `WORKER_HEARTBEAT_URL` if set.

### 5.2 Transactional Outbox Dispatcher (Polls Every 5 Seconds)
```sql
WITH claimed AS (
  SELECT id FROM notification_outbox
  WHERE (status IN ('PENDING', 'FAILED_RETRY') AND next_attempt_at <= NOW())
     OR (status = 'PROCESSING' AND locked_until <= NOW())
  ORDER BY created_at ASC
  LIMIT 50
  FOR UPDATE SKIP LOCKED
)
UPDATE notification_outbox o
SET status = 'PROCESSING',
    locked_until = NOW() + interval '120 seconds',
    attempts = o.attempts + 1
FROM claimed
WHERE o.id = claimed.id
RETURNING o.*;
```
For each claimed row, dispatch outside the DB transaction to the configured `NotificationChannel` (`EMAIL`, `WEB_PUSH`). Delivery is at-least-once. On success: `status = 'DELIVERED', delivered_at = NOW()`. On transient error: if `attempts >= 5`, mark `DEAD_LETTER`; else `status = 'FAILED_RETRY', next_attempt_at = NOW() + (15 * 2^(attempts-1)) seconds`.

### 5.3 What gets written, and where
In the business transaction: in-app rows go **directly** into `notifications`; email and push go into
`notification_outbox` with `event_key = <event>:<entityId>:<userId>:<channel>`.

| Event | In-app | Push | Email |
| :--- | :-: | :-: | :-: |
| New listing nearby (NGOs) | yes | yes | no |
| Reservation requested (donor) | yes | yes | yes |
| Accepted / declined / cancelled / expired | yes | yes | accepted and declined only |
| Organisation approved / rejected / suspended | yes | no | yes |
| Dispute opened or resolved; new verification submission (admin) | yes | no | yes |

Password-reset and verification mails are sent directly through `EmailProvider` after commit, so raw tokens
are never stored in the outbox. If sending fails, the user requests a new link.

---

## 6. PostGIS Discovery & Deterministic Match Scoring

```sql
SELECT d.id, d.title, d.category_id, d.quantity_unit,
       (d.total_quantity - d.committed_quantity) AS available_quantity,
       d.collection_deadline, d.food_expiry_at,
       l.city, l.area_public_label,
       ST_Y(l.public_location) AS public_lat, ST_X(l.public_location) AS public_lng,
       ST_Distance(
         l.public_location::geography,
         ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography
       ) AS distance_meters
FROM donations d
JOIN organization_locations l ON l.id = d.pickup_location_id
JOIN organizations o ON o.id = d.donor_organization_id
WHERE d.status = 'PUBLISHED'
  AND o.verification_status = 'APPROVED'
  AND (o.verification_expires_at IS NULL OR o.verification_expires_at > NOW())
  AND d.food_expiry_at > NOW()
  AND d.collection_deadline > NOW()
  AND (d.total_quantity - d.committed_quantity) >= COALESCE($minQty, 0.001)
  AND ST_DWithin(
        l.public_location::geography,
        ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography,
        $radiusMeters
      )
ORDER BY distance_meters ASC, d.collection_deadline ASC, d.id   -- switch by `sort`; id keeps paging stable
LIMIT $pageSize OFFSET $offset;
```
`public_location` is `fuzzPublicCoordinate(location)` (~400 m grid), written when the branch is saved. Radius, sorting and distance use only it: returning exact distances from the true point would let three searches locate the address. `exactAddress` and `pickupInstructions` are omitted.

### New-listing alerts (pilot)
Publishing alerts every approved NGO whose primary `public_location` is within the default radius: in-app and
Web Push, no email. The weighted priority score and 10-minute widening from v1.3 are deferred: there is no
completion history to score on, and delaying alerts costs food.

---

## 7. Sessions and account recovery
Access token (15 min) held in memory; refresh token (30 days) in an `httpOnly`, `SameSite=Lax` cookie, stored
hashed in `auth_tokens` and rotated on use. Password reset and email verification use the same table with a
single-use, expiring hash. The web app and API are served from one origin (proxy `/api`).
A password reset or suspension revokes all of that user's refresh tokens. Reusing an already rotated refresh token
revokes every session for the user.

**Account deletion requests (ADR-028).** Rows referenced by audit and collection history cannot be deleted, so
`pnpm admin:erase-user` anonymises: replace email, name and phone with placeholders, clear the password hash, set the
account inactive, delete its tokens, push subscriptions, notifications and unsent outbox rows. Clear collector name and
phone on that organisation's closed reservations. Free text in append-only rows stays, so never put personal data there.

## 8. Withdrawing a listing with open reservations
`WITHDRAW` requires a reason (`WithdrawDonationBodySchema`), locks `donations` then open `reservations` in the
same transaction, cancels every `REQUESTED`, `ACCEPTED`, and `READY_FOR_PICKUP` reservation **where
`donor_confirmed_handover_at IS NULL`**, releases their stock once, revokes their active passes, and notifies the NGOs.
Any reservation where the donor already confirmed physical handover (`donor_confirmed_handover_at IS NOT NULL`) is
left untouched so recipient confirmation or the 24-hour dispute sweep completes it accurately.

## 9. Suspension and expired verification
Approval can be withdrawn at any time, so every publish, reserve, accept, pass and discovery path checks the
organisation's **current** status. Suspending runs in one transaction, locking organisation -> donations ->
reservations (`FOR NO KEY UPDATE` on the organisation):
- Donor: withdraw its `PUBLISHED` listings exactly as in §8.
- NGO: cancel its open reservations that have no donor confirmation, releasing stock once, and revoke passes.
- Write audit and notification rows. Handed-over reservations continue to completion or dispute.

Publishing takes `FOR SHARE` on the donor organisation before touching the donation, so it cannot race a suspension.
A user with `account_status != 'ACTIVE'` is refused on every request; guards read the database, not token claims.

## 10. Publish and file uploads
**Publish** revalidates on the server: `DRAFT`, donor approved, `donorSafetyAttested`, deadline in the future,
deadline <= expiry, 15% shelf-life rule at the deadline, whole numbers for counted units. A draft that was
valid yesterday may not be valid now. A published listing allows edits only to `description`.

**Uploads** go through the API as multipart (ADR-021): size cap 5 MB enforced while streaming, type from magic
bytes, random object key, SHA-256 stored, private bucket. Upload to storage first, then insert the row; an orphaned
object is harmless, a row without a file is not. Downloads use signed URLs (<= 300 s).

## 11. Bootstrap, demo data and tests
`pnpm admin:create` (email, password from a prompt) is the only way to create the first admin. The demo seed and
every test helper refuse database hosts other than `localhost`/`127.0.0.1`. Tests use `TEST_DATABASE_URL`.
