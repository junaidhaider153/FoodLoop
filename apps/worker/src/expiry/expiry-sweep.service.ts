import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  assertDonationTransition,
  assertReservationTransition,
  canOpenDispute,
  shouldReleaseAllocation,
  type DonationStatus,
  type ReservationStatus,
} from "@foodloop/contracts";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";

const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const DEFAULT_BATCH_SIZE = 100; // configs/reservation_policy.yaml: expiry_worker.batch_size
const IDEMPOTENCY_DELETE_BATCH_SIZE = 500;
const RECIPIENT_CONFIRM_TIMEOUT_HOURS = 24; // configs/reservation_policy.yaml

export interface ExpirySweepSummary {
  expiredHolds: number;
  expiredNoShows: number;
  escalatedDisputes: number;
  expiredListings: number;
  expiryRiskNudges: number;
  deletedIdempotencyKeys: number;
  heartbeatPinged: boolean;
}

interface ReservationLockRow {
  id: string;
  donation_id: string;
  recipient_organization_id: string;
  requested_by: string;
  requested_quantity: string;
  status: ReservationStatus;
  allocation_released: boolean;
  hold_expires_at: Date | string | null;
  donor_confirmed_handover_at: Date | string | null;
  recipient_confirmed_receipt_at: Date | string | null;
}

interface DonationLockRow {
  id: string;
  donor_organization_id: string;
  created_by: string;
  title: string;
  status: DonationStatus;
  collection_deadline: Date | string;
  food_expiry_at: Date | string;
}

/**
 * Worker Expiry Sweep & Idempotency Cleanup (TDD §5.1, ADR-002, T2.7).
 *
 * CRITICAL LOCK ORDER INVARIANT:
 * Always reads candidate IDs UNLOCKED first, then handles each item in its own
 * transaction locking parent `donations` FIRST, then `reservations` SECOND.
 * Never locks `reservations` before `donations`.
 */
@Injectable()
export class ExpirySweepService {
  constructor(@Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool) {}

  private async withTx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Expires one candidate reservation (unanswered REQUESTED hold or post-deadline ACCEPTED/READY no-show)
   * locking parent `donations` FIRST, then `reservations` SECOND.
   */
  private async expireReservationCandidate(
    donationId: string,
    reservationId: string,
    correlationId: string
  ): Promise<"hold" | "no_show" | "noop"> {
    return this.withTx(async (client) => {
      const donRes = await client.query<DonationLockRow>(
        `SELECT id, donor_organization_id, created_by, title, status,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0];
      if (!donation) return "noop";

      const resQuery = await client.query<ReservationLockRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const res = resQuery.rows[0];
      if (
        !res ||
        res.allocation_released ||
        res.donor_confirmed_handover_at !== null ||
        !["REQUESTED", "ACCEPTED", "READY_FOR_PICKUP"].includes(res.status)
      ) {
        return "noop";
      }

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();
      const deadlinePassed =
        new Date(donation.collection_deadline).getTime() <= nowMs ||
        new Date(donation.food_expiry_at).getTime() <= nowMs;
      const holdPassed =
        res.hold_expires_at !== null && new Date(res.hold_expires_at).getTime() <= nowMs;

      const isHoldExpiry = res.status === "REQUESTED" && (holdPassed || deadlinePassed);
      const isNoShow =
        (res.status === "ACCEPTED" || res.status === "READY_FOR_PICKUP") && deadlinePassed;

      if (!isHoldExpiry && !isNoShow) {
        return "noop";
      }

      const nextStatus = assertReservationTransition(res.status, "EXPIRE_HOLD");
      const reason = isNoShow ? "Accepted pickup no-show after collection deadline" : "Hold window expired";

      if (shouldReleaseAllocation(nextStatus) && !res.allocation_released) {
        await client.query(
          `UPDATE donations
           SET committed_quantity = committed_quantity - $2::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [donationId, res.requested_quantity]
        );
        await client.query(
          `UPDATE reservations
           SET status = $2,
               allocation_released = true,
               decision_at = statement_timestamp(),
               decision_reason = $3,
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [res.id, nextStatus, reason]
        );
      }

      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [res.id]
      );

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, NULL, $2, $3, $4, $5::numeric(12,3), $6)`,
        [
          res.id,
          isNoShow ? "NO_SHOW" : "STATE_TRANSITION",
          res.status,
          nextStatus,
          res.requested_quantity,
          reason,
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, before_summary, after_summary
         )
         VALUES (NULL, $1, 'RESERVATION_EXPIRED', 'reservation', $2, $3, $4, $5::jsonb, $6::jsonb)`,
        [
          res.recipient_organization_id,
          res.id,
          correlationId,
          reason,
          JSON.stringify({ status: res.status, allocationReleased: false }),
          JSON.stringify({ status: nextStatus, allocationReleased: true, noShow: isNoShow }),
        ]
      );

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'RESERVATION_EXPIRED', 'reservation', $2, $3, $4)`,
        [
          res.requested_by,
          res.id,
          isNoShow ? "Reservation expired (no-show)" : "Reservation hold expired",
          reason,
        ]
      );

      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'WEB_PUSH', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `reservation_expired:${res.id}:${res.requested_by}:WEB_PUSH`,
          res.requested_by,
          JSON.stringify({
            event: "RESERVATION_EXPIRED",
            reservationId: res.id,
            donationId,
            noShow: isNoShow,
          }),
        ]
      );

      return isNoShow ? "no_show" : "hold";
    });
  }

  /**
   * Escalates a half-confirmed reservation (donor confirmed > 24h ago, recipient silent) to DISPUTED (TDD §5.1, T-21).
   * Stock stays committed (frozen for admin resolution per ADR-027).
   */
  private async escalateHalfConfirmedCandidate(
    donationId: string,
    reservationId: string,
    correlationId: string
  ): Promise<boolean> {
    return this.withTx(async (client) => {
      const donRes = await client.query<DonationLockRow>(
        `SELECT id, donor_organization_id, created_by, title, status,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0];
      if (!donation) return false;

      const resQuery = await client.query<ReservationLockRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const res = resQuery.rows[0];
      if (
        !res ||
        res.recipient_confirmed_receipt_at !== null ||
        !canOpenDispute(res.status, res.donor_confirmed_handover_at)
      ) {
        return false;
      }

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const cutoffMs =
        new Date(nowRes.rows[0]!.now_ts).getTime() - RECIPIENT_CONFIRM_TIMEOUT_HOURS * 3_600_000;
      if (new Date(res.donor_confirmed_handover_at!).getTime() > cutoffMs) {
        return false;
      }

      const nextStatus = assertReservationTransition(res.status, "OPEN_DISPUTE");
      const reason = `Recipient did not confirm receipt within ${RECIPIENT_CONFIRM_TIMEOUT_HOURS} hours of donor handover.`;

      await client.query(
        `UPDATE reservations
         SET status = $2,
             decision_at = statement_timestamp(),
             decision_reason = $3,
             updated_at = statement_timestamp()
         WHERE id = $1`,
        [res.id, nextStatus, reason]
      );

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, NULL, 'DISPUTE_OPENED', $2, $3, $4::numeric(12,3), $5)`,
        [res.id, res.status, nextStatus, res.requested_quantity, reason]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, before_summary, after_summary
         )
         VALUES (NULL, $1, 'RESERVATION_AUTO_DISPUTED', 'reservation', $2, $3, $4, $5::jsonb, $6::jsonb)`,
        [
          res.recipient_organization_id,
          res.id,
          correlationId,
          reason,
          JSON.stringify({ status: res.status }),
          JSON.stringify({ status: nextStatus }),
        ]
      );

      // Notify donor creator, NGO requester, and active platform admins via in-app inbox (TDD §5.3)
      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         SELECT u.id, 'DISPUTE_OPENED', 'reservation', $1, 'Handover escalated to dispute', $2
         FROM user_profiles u
         WHERE u.id IN ($3, $4)
            OR (u.system_role IN ('ADMIN', 'SUPER_ADMIN') AND u.account_status = 'ACTIVE')`,
        [res.id, reason, donation.created_by, res.requested_by]
      );

      return true;
    });
  }

  /**
   * Expires an overdue PUBLISHED listing and any remaining REQUESTED holds on it (TDD §5.1).
   */
  private async expireOverdueListingCandidate(
    donationId: string,
    correlationId: string
  ): Promise<{ listingExpired: boolean; holdsExpired: number }> {
    return this.withTx(async (client) => {
      const donRes = await client.query<DonationLockRow>(
        `SELECT id, donor_organization_id, created_by, title, status,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0];
      if (!donation || donation.status !== "PUBLISHED") {
        return { listingExpired: false, holdsExpired: 0 };
      }

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();
      if (
        new Date(donation.collection_deadline).getTime() > nowMs &&
        new Date(donation.food_expiry_at).getTime() > nowMs
      ) {
        return { listingExpired: false, holdsExpired: 0 };
      }

      const nextDonStatus = assertDonationTransition(donation.status, "EXPIRE");
      let holdsExpired = 0;

      // Lock remaining REQUESTED holds on this listing SECOND (ADR-002)
      const holdRows = await client.query<ReservationLockRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE donation_id = $1
           AND status = 'REQUESTED'
           AND allocation_released = false
         ORDER BY id ASC
         FOR UPDATE`,
        [donationId]
      );

      for (const r of holdRows.rows) {
        const nextResStatus = assertReservationTransition(r.status, "EXPIRE_HOLD");
        await client.query(
          `UPDATE donations
           SET committed_quantity = committed_quantity - $2::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [donationId, r.requested_quantity]
        );
        await client.query(
          `UPDATE reservations
           SET status = $2,
               allocation_released = true,
               decision_at = statement_timestamp(),
               decision_reason = 'Parent listing expired',
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [r.id, nextResStatus]
        );
        await client.query(
          `INSERT INTO collection_events (
             reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
           )
           VALUES ($1, NULL, 'STATE_TRANSITION', $2, $3, $4::numeric(12,3), 'Parent listing expired')`,
          [r.id, r.status, nextResStatus, r.requested_quantity]
        );
        await client.query(
          `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
           VALUES ($1, 'WEB_PUSH', $2, $3::jsonb)
           ON CONFLICT (event_key) DO NOTHING`,
          [
            `reservation_expired:${r.id}:${r.requested_by}:WEB_PUSH`,
            r.requested_by,
            JSON.stringify({ event: "RESERVATION_EXPIRED", reservationId: r.id, donationId }),
          ]
        );
        holdsExpired += 1;
      }

      await client.query(
        `UPDATE donations
         SET status = $2, updated_at = statement_timestamp()
         WHERE id = $1`,
        [donationId, nextDonStatus]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           before_summary, after_summary
         )
         VALUES (NULL, $1, 'DONATION_EXPIRED', 'donation', $2, $3, $4::jsonb, $5::jsonb)`,
        [
          donation.donor_organization_id,
          donationId,
          correlationId,
          JSON.stringify({ status: donation.status }),
          JSON.stringify({ status: nextDonStatus, holdsExpired }),
        ]
      );

      return { listingExpired: true, holdsExpired };
    });
  }

  private async cleanupExpiredIdempotencyKeys(): Promise<number> {
    let totalDeleted = 0;
    for (let batch = 0; batch < 10; batch++) {
      const delRes = await this.pool.query(
        `DELETE FROM idempotency_keys
         WHERE id IN (
           SELECT id FROM idempotency_keys
           WHERE expires_at <= NOW()
           LIMIT $1
         )`,
        [IDEMPOTENCY_DELETE_BATCH_SIZE]
      );
      const deleted = delRes.rowCount ?? 0;
      totalDeleted += deleted;
      if (deleted < IDEMPOTENCY_DELETE_BATCH_SIZE) break;
    }
    return totalDeleted;
  }

  private async pingHeartbeat(): Promise<boolean> {
    const url = process.env.WORKER_HEARTBEAT_URL?.trim();
    if (!url) return false;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, { method: "GET", signal: controller.signal });
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return false;
    }
  }

  /**
   * Sends at-most-once deterministic IN_APP nudge to the listing creator when a PUBLISHED
   * listing crosses >=50% of its pickup window with >40% stock still unreserved (T4.3).
   * Atomically stamps `expiry_risk_nudge_sent_at` inside the DB transaction so repeated
   * 60s sweeps or concurrent worker replicas never emit duplicate nudges.
   */
  private async sendExpiryRiskNudgeCandidate(
    donationId: string,
    correlationId: string
  ): Promise<boolean> {
    return this.withTx(async (client) => {
      const donRes = await client.query<{
        id: string;
        donor_organization_id: string;
        created_by: string;
        title: string;
        total_quantity: string;
        committed_quantity: string;
        quantity_unit: string;
        published_at: Date | string | null;
        collection_deadline: Date | string;
        food_expiry_at: Date | string;
        expiry_risk_nudge_sent_at: Date | string | null;
        status: DonationStatus;
      }>(
        `SELECT id, donor_organization_id, created_by, title,
                total_quantity, committed_quantity, quantity_unit,
                published_at, collection_deadline, food_expiry_at,
                expiry_risk_nudge_sent_at, status
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const d = donRes.rows[0];
      if (!d || d.status !== "PUBLISHED" || d.expiry_risk_nudge_sent_at !== null || !d.published_at) {
        return false;
      }

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();
      const publishedMs = new Date(d.published_at).getTime();
      const deadlineMs = new Date(d.collection_deadline).getTime();
      const expiryMs = new Date(d.food_expiry_at).getTime();

      if (deadlineMs <= nowMs || expiryMs <= nowMs || deadlineMs <= publishedMs) {
        return false;
      }

      const total = Number(d.total_quantity);
      const committed = Number(d.committed_quantity);
      const remaining = Math.max(0, Number((total - committed).toFixed(3)));
      const unreservedRatio = remaining / Math.max(0.001, total);
      const elapsedRatio = (nowMs - publishedMs) / (deadlineMs - publishedMs);

      if (elapsedRatio < 0.5 || unreservedRatio <= 0.4) {
        return false;
      }

      const stamped = await client.query<{ id: string }>(
        `UPDATE donations
         SET expiry_risk_nudge_sent_at = statement_timestamp()
         WHERE id = $1 AND expiry_risk_nudge_sent_at IS NULL
         RETURNING id`,
        [donationId]
      );
      if ((stamped.rowCount ?? 0) !== 1) {
        return false;
      }

      const minsLeft = Math.max(1, Math.round((deadlineMs - nowMs) / 60_000));
      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'EXPIRY_RISK_TRIAGE', 'donation', $2, $3, $4)`,
        [
          d.created_by,
          d.id,
          `Expiry risk: "${d.title}" still has ${remaining} ${d.quantity_unit} unclaimed`,
          `Over half of the pickup window has elapsed (${minsLeft} min left). Open Expiry Triage on My Listings to review outreach suggestions.`,
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, after_summary
         )
         VALUES (NULL, $1, 'EXPIRY_RISK_NUDGE_SENT', 'donation', $2, $3, $4, $5::jsonb)`,
        [
          d.donor_organization_id,
          d.id,
          correlationId,
          "Deterministic expiry-risk threshold crossed (>=50% window elapsed, >40% unreserved)",
          JSON.stringify({
            remainingQuantity: remaining,
            quantityUnit: d.quantity_unit,
            minutesUntilDeadline: minsLeft,
          }),
        ]
      );

      return true;
    });
  }

  /**
   * Executes one full idempotent expiry sweep pass (TDD §5.1).
   */
  async runSweep(batchSize = DEFAULT_BATCH_SIZE): Promise<ExpirySweepSummary> {
    const correlationId = `sweep_${randomUUID().replace(/-/g, "")}`;
    let expiredHolds = 0;
    let expiredNoShows = 0;
    let escalatedDisputes = 0;
    let expiredListings = 0;
    let expiryRiskNudges = 0;

    // 1. Read unlocked candidate IDs for unanswered REQUESTED holds
    const holdCandidates = await this.pool.query<{ id: string; donation_id: string }>(
      `SELECT id, donation_id
       FROM reservations
       WHERE status = 'REQUESTED'
         AND allocation_released = false
         AND hold_expires_at <= NOW()
       ORDER BY hold_expires_at ASC
       LIMIT $1`,
      [batchSize]
    );
    for (const c of holdCandidates.rows) {
      const outcome = await this.expireReservationCandidate(c.donation_id, c.id, correlationId);
      if (outcome === "hold") expiredHolds += 1;
      else if (outcome === "no_show") expiredNoShows += 1;
    }

    // 2. Read unlocked candidate IDs for accepted/ready no-shows past donation deadline
    const noShowCandidates = await this.pool.query<{ id: string; donation_id: string }>(
      `SELECT r.id, r.donation_id
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       WHERE r.status IN ('ACCEPTED', 'READY_FOR_PICKUP')
         AND r.allocation_released = false
         AND r.donor_confirmed_handover_at IS NULL
         AND (d.collection_deadline <= NOW() OR d.food_expiry_at <= NOW())
       ORDER BY d.collection_deadline ASC
       LIMIT $1`,
      [batchSize]
    );
    for (const c of noShowCandidates.rows) {
      const outcome = await this.expireReservationCandidate(c.donation_id, c.id, correlationId);
      if (outcome === "no_show") expiredNoShows += 1;
    }

    // 3. Read unlocked candidate IDs for half-confirmed reservations (> 24h silent recipient)
    const halfConfirmedCandidates = await this.pool.query<{ id: string; donation_id: string }>(
      `SELECT id, donation_id
       FROM reservations
       WHERE status IN ('ACCEPTED', 'READY_FOR_PICKUP')
         AND donor_confirmed_handover_at IS NOT NULL
         AND recipient_confirmed_receipt_at IS NULL
         AND donor_confirmed_handover_at <= NOW() - make_interval(hours => $1)
       ORDER BY donor_confirmed_handover_at ASC
       LIMIT $2`,
      [RECIPIENT_CONFIRM_TIMEOUT_HOURS, batchSize]
    );
    for (const c of halfConfirmedCandidates.rows) {
      const escalated = await this.escalateHalfConfirmedCandidate(
        c.donation_id,
        c.id,
        correlationId
      );
      if (escalated) escalatedDisputes += 1;
    }

    // 4. Read unlocked candidate IDs for overdue PUBLISHED listings
    const overdueListings = await this.pool.query<{ id: string }>(
      `SELECT id
       FROM donations
       WHERE status = 'PUBLISHED'
         AND (collection_deadline <= NOW() OR food_expiry_at <= NOW())
       ORDER BY collection_deadline ASC
       LIMIT $1`,
      [batchSize]
    );
    for (const d of overdueListings.rows) {
      const res = await this.expireOverdueListingCandidate(d.id, correlationId);
      if (res.listingExpired) expiredListings += 1;
      expiredHolds += res.holdsExpired;
    }

    // 4b. Read unlocked candidate IDs for at-most-once deterministic expiry-risk IN_APP nudges (T4.3)
    const expiryRiskCandidates = await this.pool.query<{ id: string }>(
      `SELECT id
       FROM donations
       WHERE status = 'PUBLISHED'
         AND expiry_risk_nudge_sent_at IS NULL
         AND published_at IS NOT NULL
         AND collection_deadline > NOW()
         AND food_expiry_at > NOW()
         AND ((total_quantity - committed_quantity) / NULLIF(total_quantity, 0)) > 0.40
         AND EXTRACT(EPOCH FROM (NOW() - published_at)) >=
             0.50 * EXTRACT(EPOCH FROM (collection_deadline - published_at))
       ORDER BY collection_deadline ASC
       LIMIT $1`,
      [batchSize]
    );
    for (const d of expiryRiskCandidates.rows) {
      const nudged = await this.sendExpiryRiskNudgeCandidate(d.id, correlationId);
      if (nudged) expiryRiskNudges += 1;
    }

    // 5. Batched expired idempotency_keys cleanup
    const deletedIdempotencyKeys = await this.cleanupExpiredIdempotencyKeys();

    // 6. Ping optional dead-man's-switch heartbeat strictly outside DB transactions
    const heartbeatPinged = await this.pingHeartbeat();

    return {
      expiredHolds,
      expiredNoShows,
      escalatedDisputes,
      expiredListings,
      expiryRiskNudges,
      deletedIdempotencyKeys,
      heartbeatPinged,
    };
  }
}
