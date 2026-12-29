import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  assertReservationTransition,
  canIssuePickupPass,
  canOpenDispute,
  type ConfirmCollectionBodySchema,
  type OpenDisputeBodySchema,
  type QuantityUnit,
  type ReservationStatus,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { getCollectionTokenHmacSecret } from "../../common/config.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { mapDatabaseError } from "../reservations/reservation.errors.js";

const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const TOKEN_TTL_MINUTES = 180; // configs/reservation_policy.yaml: handover.token_ttl_minutes
const MAX_PIN_ATTEMPTS = 5; // configs/reservation_policy.yaml: handover.max_pin_attempts
const FRACTIONAL_UNITS: ReadonlySet<QuantityUnit> = new Set(["kg", "litre"]);

interface RawDonationRow {
  id: string;
  donor_organization_id: string;
  created_by: string;
  title: string;
  total_quantity: string;
  committed_quantity: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  collection_deadline: Date | string;
  food_expiry_at: Date | string;
}

interface RawReservationRow {
  id: string;
  donation_id: string;
  recipient_organization_id: string;
  requested_by: string;
  requested_quantity: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  status: ReservationStatus;
  allocation_released: boolean;
  donor_reported_quantity: string | null;
  donor_confirmed_handover_at: Date | string | null;
  recipient_confirmed_receipt_at: Date | string | null;
}

interface RawTokenRow {
  id: string;
  qr_token_hash: string;
  fallback_pin_hash: string;
  failed_pin_attempts: number;
  expires_at: Date | string;
  used_at: Date | string | null;
  revoked_at: Date | string | null;
}

function hmacSecret(rawValue: string): string {
  return createHmac("sha256", getCollectionTokenHmacSecret()).update(rawValue).digest("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function toMilli(val: number | string): number {
  return Math.round(Number(val) * 1000);
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class CollectionsService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly auditService: AuditService
  ) {}

  private async findDonationId(reservationId: string): Promise<string> {
    const res = await this.pool.query<{ donation_id: string }>(
      `SELECT donation_id FROM reservations WHERE id = $1`,
      [reservationId]
    );
    const donationId = res.rows[0]?.donation_id;
    if (!donationId) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }
    return donationId;
  }

  private async withTx<T>(
    correlationId: string,
    fn: (client: pg.PoolClient) => Promise<T>
  ): Promise<T> {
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
      throw mapDatabaseError(err, correlationId);
    } finally {
      client.release();
    }
  }

  private validateActualQuantity(
    actualQuantity: number,
    requestedQuantity: string,
    unit: QuantityUnit
  ): void {
    if (!FRACTIONAL_UNITS.has(unit) && !Number.isInteger(actualQuantity)) {
      throw new AppException(
        400,
        "VALIDATION_ERROR",
        `Unit "${unit}" requires a whole-number collected quantity.`
      );
    }
    const actualMilli = toMilli(actualQuantity);
    const reqMilli = toMilli(requestedQuantity);
    if (actualMilli <= 0 || actualMilli > reqMilli) {
      throw new AppException(
        400,
        "VALIDATION_ERROR",
        `actualQuantity must be greater than 0 and at most ${requestedQuantity}.`
      );
    }
  }

  /**
   * Issues (or rotates) a delegated QR + 6-digit PIN pickup pass (TDD §4.1, ADR-007).
   * Strictly recipient NGO only; stores ONLY HMAC-SHA256 hashes; forbidden after donor handover (T-25).
   */
  async issuePickupPass(
    user: AuthenticatedUser,
    reservationId: string,
    correlationId: string = randomUUID()
  ): Promise<{ reservationId: string; qrToken: string; fallbackPin: string; expiresAt: string }> {
    const donationId = await this.findDonationId(reservationId);

    const rawQrToken = randomBytes(32).toString("base64url");
    const rawPin = String(randomInt(100000, 1000000));
    const qrTokenHash = hmacSecret(rawQrToken);
    const fallbackPinHash = hmacSecret(rawPin);

    return this.withTx(correlationId, async (client) => {
      // Lock donations FIRST, then reservations SECOND (ADR-002)
      const donRes = await client.query<RawDonationRow>(
        `SELECT id, donor_organization_id, created_by, title, total_quantity,
                committed_quantity, collected_quantity, quantity_unit,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0]!;

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit, status,
                allocation_released, donor_reported_quantity,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new AppException(404, "NOT_FOUND", "Reservation not found.");
      }

      // Authorized ONLY for recipient organization members (donor must never receive the pass)
      const isRecipient = user.memberships.some(
        (m) => m.organizationId === reservation.recipient_organization_id
      );
      if (!isRecipient) {
        throw new AppException(
          403,
          "FORBIDDEN",
          "Only the recipient organization can issue a delegated pickup pass."
        );
      }

      // Check both organizations are currently APPROVED & unexpired (ADR-024)
      const orgsRes = await client.query<{
        id: string;
        verification_status: string;
        verification_expires_at: Date | string | null;
        now_ts: Date | string;
      }>(
        `SELECT id, verification_status, verification_expires_at,
                statement_timestamp() AS now_ts
         FROM organizations
         WHERE id IN ($1, $2)`,
        [donation.donor_organization_id, reservation.recipient_organization_id]
      );
      const nowMs = new Date(orgsRes.rows[0]!.now_ts).getTime();
      for (const o of orgsRes.rows) {
        const ok =
          o.verification_status === "APPROVED" &&
          (o.verification_expires_at === null ||
            new Date(o.verification_expires_at).getTime() > nowMs);
        if (!ok) {
          throw new AppException(
            403,
            "ORG_NOT_VERIFIED",
            "Both donor and recipient organizations must be currently approved."
          );
        }
      }

      if (
        reservation.allocation_released ||
        !canIssuePickupPass(reservation.status, reservation.donor_confirmed_handover_at)
      ) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "Pickup pass cannot be issued in the current state or after donor handover confirmation."
        );
      }

      const deadlineMs = new Date(donation.collection_deadline).getTime();
      const expiryMs = new Date(donation.food_expiry_at).getTime();
      if (deadlineMs <= nowMs || expiryMs <= nowMs) {
        throw new AppException(409, "LISTING_EXPIRED", "Donation collection deadline has passed.");
      }

      // Revoke any active prior token before inserting replacement (enforced by unique partial index)
      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [reservationId]
      );

      const expiresAt = new Date(Math.min(nowMs + TOKEN_TTL_MINUTES * 60_000, deadlineMs));
      const tokRes = await client.query<{ id: string; expires_at: Date }>(
        `INSERT INTO collection_tokens (
           reservation_id, qr_token_hash, fallback_pin_hash, issued_by, expires_at
         )
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, expires_at`,
        [reservationId, qrTokenHash, fallbackPinHash, user.id, expiresAt]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: reservation.recipient_organization_id,
        action: "PICKUP_PASS_ISSUED",
        entityType: "collection_token",
        entityId: tokRes.rows[0]!.id,
        correlationId,
        afterSummary: {
          reservationId,
          expiresAt: tokRes.rows[0]!.expires_at.toISOString(),
        },
      });

      return {
        reservationId,
        qrToken: rawQrToken,
        fallbackPin: rawPin,
        expiresAt: tokRes.rows[0]!.expires_at.toISOString(),
      };
    });
  }

  /**
   * Two-party handover confirmation & partial-collection reconciliation (TDD §4.2).
   * - Donor confirms FIRST with QR token XOR 6-digit PIN (wrong PIN commits attempt increment before throwing 403).
   * - Recipient confirms SECOND (matching quantity -> COMPLETED + partial reconciliation; mismatch -> DISPUTED).
   */
  async confirmCollection(
    user: AuthenticatedUser,
    reservationId: string,
    body: z.infer<typeof ConfirmCollectionBodySchema>,
    correlationId: string = randomUUID()
  ) {
    const donationId = await this.findDonationId(reservationId);

    // Determine caller role safely before selecting donor vs recipient path
    const partyRes = await this.pool.query<{
      donor_organization_id: string;
      recipient_organization_id: string;
    }>(
      `SELECT d.donor_organization_id, r.recipient_organization_id
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       WHERE r.id = $1`,
      [reservationId]
    );
    const party = partyRes.rows[0];
    if (!party) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }

    const isDonor = user.memberships.some((m) => m.organizationId === party.donor_organization_id);
    const isRecipient = user.memberships.some(
      (m) => m.organizationId === party.recipient_organization_id
    );
    if (!isDonor && !isRecipient) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only the donor or recipient organization may confirm collection."
      );
    }

    if (isDonor) {
      return this.confirmAsDonor(user, donationId, reservationId, body, correlationId);
    }
    return this.confirmAsRecipient(user, donationId, reservationId, body, correlationId);
  }

  private async confirmAsDonor(
    user: AuthenticatedUser,
    donationId: string,
    reservationId: string,
    body: z.infer<typeof ConfirmCollectionBodySchema>,
    correlationId: string
  ) {
    if (!body.qrToken && !body.fallbackPin) {
      throw new AppException(
        400,
        "VALIDATION_ERROR",
        "Donor confirmation requires either qrToken or fallbackPin."
      );
    }

    // Track failed-attempt rejection so we COMMIT the incremented counter before throwing 403 (TDD §4.2, T-13)
    let tokenRejection: AppException | null = null;

    const result = await this.withTx(correlationId, async (client) => {
      // Lock order: donations -> reservations -> active collection_tokens (TDD §4.2, T-34)
      const donRes = await client.query<RawDonationRow>(
        `SELECT id, donor_organization_id, created_by, title, total_quantity,
                committed_quantity, collected_quantity, quantity_unit,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0]!;

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit, status,
                allocation_released, donor_reported_quantity,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new AppException(404, "NOT_FOUND", "Reservation not found.");
      }

      if (
        !["ACCEPTED", "READY_FOR_PICKUP"].includes(reservation.status) ||
        reservation.allocation_released ||
        reservation.donor_confirmed_handover_at !== null
      ) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "Donor handover can only be confirmed once on an active ACCEPTED or READY_FOR_PICKUP reservation."
        );
      }

      this.validateActualQuantity(
        body.actualQuantity,
        reservation.requested_quantity,
        reservation.quantity_unit
      );

      // Lock active collection token for this reservation
      const tokRes = await client.query<RawTokenRow & { now_ts: Date | string }>(
        `SELECT id, qr_token_hash, fallback_pin_hash, failed_pin_attempts,
                expires_at, used_at, revoked_at,
                statement_timestamp() AS now_ts
         FROM collection_tokens
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL
         FOR UPDATE`,
        [reservationId]
      );
      const tokenRow = tokRes.rows[0];
      if (!tokenRow) {
        throw new AppException(
          403,
          "COLLECTION_TOKEN_INVALID",
          "No active pickup pass exists for this reservation."
        );
      }

      const nowMs = new Date(tokenRow.now_ts).getTime();
      if (new Date(tokenRow.expires_at).getTime() <= nowMs) {
        await client.query(
          `UPDATE collection_tokens SET revoked_at = statement_timestamp() WHERE id = $1`,
          [tokenRow.id]
        );
        tokenRejection = new AppException(
          403,
          "COLLECTION_TOKEN_INVALID",
          "Pickup pass has expired."
        );
        return null;
      }

      const presentedHash = hmacSecret(body.qrToken ?? body.fallbackPin!);
      const expectedHash = body.qrToken ? tokenRow.qr_token_hash : tokenRow.fallback_pin_hash;
      const matches = safeHexEqual(presentedHash, expectedHash);

      if (!matches) {
        const nextAttempts = tokenRow.failed_pin_attempts + 1;
        const shouldRevoke = nextAttempts >= MAX_PIN_ATTEMPTS;
        await client.query(
          `UPDATE collection_tokens
           SET failed_pin_attempts = $2,
               revoked_at = CASE WHEN $3 THEN statement_timestamp() ELSE revoked_at END
           WHERE id = $1`,
          [tokenRow.id, nextAttempts, shouldRevoke]
        );
        await this.auditService.record(client, {
          actorId: user.id,
          organizationId: donation.donor_organization_id,
          action: shouldRevoke ? "COLLECTION_TOKEN_LOCKED" : "COLLECTION_TOKEN_FAILED_ATTEMPT",
          entityType: "collection_token",
          entityId: tokenRow.id,
          correlationId,
          afterSummary: { failedPinAttempts: nextAttempts, revoked: shouldRevoke },
        });
        tokenRejection = new AppException(
          403,
          "COLLECTION_TOKEN_INVALID",
          shouldRevoke
            ? "Pickup pass revoked after 5 failed verification attempts."
            : "Invalid pickup QR token or PIN."
        );
        // Return cleanly so withTx COMMITS the incremented counter/revocation!
        return null;
      }

      // Valid credential: consume token and record donor handover confirmation (status stays ACCEPTED/READY_FOR_PICKUP until NGO confirms!)
      await client.query(
        `UPDATE collection_tokens SET used_at = statement_timestamp() WHERE id = $1`,
        [tokenRow.id]
      );

      const qtyStr = body.actualQuantity.toFixed(3);
      const updRes = await client.query<RawReservationRow>(
        `UPDATE reservations
         SET donor_reported_quantity = $2::numeric(12,3),
             donor_confirmed_handover_at = statement_timestamp(),
             updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit, status,
                   allocation_released, donor_reported_quantity,
                   donor_confirmed_handover_at, recipient_confirmed_receipt_at`,
        [reservationId, qtyStr]
      );
      const updated = updRes.rows[0]!;

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES
           ($1, $2, 'QR_VERIFIED', $3, $3, $4::numeric(12,3), $5),
           ($1, $2, 'DONOR_HANDOVER', $3, $3, $4::numeric(12,3), $6)`,
        [
          reservationId,
          user.id,
          updated.status,
          qtyStr,
          body.qrToken ? "Verified via QR token" : "Verified via 6-digit PIN",
          body.notes ?? null,
        ]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: donation.donor_organization_id,
        action: "DONOR_HANDOVER_CONFIRMED",
        entityType: "reservation",
        entityId: reservationId,
        correlationId,
        afterSummary: {
          status: updated.status,
          donorReportedQuantity: updated.donor_reported_quantity,
        },
      });

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'DONOR_HANDOVER_CONFIRMED', 'reservation', $2, 'Confirm food receipt', $3)`,
        [
          reservation.requested_by,
          reservationId,
          `Donor confirmed handover of ${qtyStr} ${reservation.quantity_unit}. Please confirm receipt within 24 hours.`,
        ]
      );

      return {
        id: updated.id,
        status: updated.status,
        donorReportedQuantity: updated.donor_reported_quantity,
        donorConfirmedHandoverAt: toIso(updated.donor_confirmed_handover_at),
        recipientConfirmedReceiptAt: toIso(updated.recipient_confirmed_receipt_at),
        collectedQuantity: updated.collected_quantity,
      };
    });

    if (tokenRejection) {
      throw tokenRejection;
    }
    return result!;
  }

  private async confirmAsRecipient(
    user: AuthenticatedUser,
    donationId: string,
    reservationId: string,
    body: z.infer<typeof ConfirmCollectionBodySchema>,
    correlationId: string
  ) {
    return this.withTx(correlationId, async (client) => {
      // Lock donations FIRST, then reservations SECOND (ADR-002)
      const donRes = await client.query<RawDonationRow & { now_ts: Date | string }>(
        `SELECT id, donor_organization_id, created_by, title, total_quantity,
                committed_quantity, collected_quantity, quantity_unit,
                collection_deadline, food_expiry_at,
                statement_timestamp() AS now_ts
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0]!;

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit, status,
                allocation_released, donor_reported_quantity,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new AppException(404, "NOT_FOUND", "Reservation not found.");
      }

      // Donor MUST confirm first (TDD §4.2, T-25)
      if (
        !["ACCEPTED", "READY_FOR_PICKUP"].includes(reservation.status) ||
        reservation.donor_confirmed_handover_at === null ||
        reservation.donor_reported_quantity === null ||
        reservation.recipient_confirmed_receipt_at !== null
      ) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "Recipient can confirm receipt only after donor handover confirmation."
        );
      }

      this.validateActualQuantity(
        body.actualQuantity,
        reservation.requested_quantity,
        reservation.quantity_unit
      );

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();

      const actualMilli = toMilli(body.actualQuantity);
      const donorMilli = toMilli(reservation.donor_reported_quantity);
      const requestedMilli = toMilli(reservation.requested_quantity);

      if (actualMilli === donorMilli) {
        // Quantities match -> COMPLETE and reconcile partial collection remainder (ADR-004, T-15)
        const nextStatus = assertReservationTransition(reservation.status, "COMPLETE");
        const uncollectedMilli = requestedMilli - actualMilli;
        const actualStr = (actualMilli / 1000).toFixed(3);
        const uncollectedStr = (uncollectedMilli / 1000).toFixed(3);

        await client.query(
          `UPDATE donations
           SET collected_quantity = collected_quantity + $2::numeric(12,3),
               committed_quantity = committed_quantity - $3::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [donationId, actualStr, uncollectedStr]
        );

        const updRes = await client.query<RawReservationRow>(
          `UPDATE reservations
           SET status = $2,
               collected_quantity = $3::numeric(12,3),
               recipient_confirmed_receipt_at = statement_timestamp(),
               updated_at = statement_timestamp()
           WHERE id = $1
           RETURNING id, donation_id, recipient_organization_id, requested_by,
                     requested_quantity, collected_quantity, quantity_unit, status,
                     allocation_released, donor_reported_quantity,
                     donor_confirmed_handover_at, recipient_confirmed_receipt_at`,
          [reservationId, nextStatus, actualStr]
        );
        const updated = updRes.rows[0]!;

        await client.query(
          `INSERT INTO collection_events (
             reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
           )
           VALUES ($1, $2, 'RECIPIENT_RECEIPT', $3, $4, $5::numeric(12,3), $6)`,
          [reservationId, user.id, reservation.status, nextStatus, actualStr, body.notes ?? null]
        );

        let uncollectedExpired = false;
        if (uncollectedMilli > 0 && new Date(donation.collection_deadline).getTime() <= nowMs) {
          uncollectedExpired = true;
          await client.query(
            `INSERT INTO collection_events (
               reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
             )
             VALUES ($1, NULL, 'UNCOLLECTED_EXPIRED', $2, $2, $3::numeric(12,3), 'Uncollected remainder expired past collection_deadline')`,
            [reservationId, nextStatus, uncollectedStr]
          );
        }

        await this.auditService.record(client, {
          actorId: user.id,
          organizationId: reservation.recipient_organization_id,
          action: "RESERVATION_COMPLETED",
          entityType: "reservation",
          entityId: reservationId,
          correlationId,
          afterSummary: {
            status: updated.status,
            collectedQuantity: updated.collected_quantity,
            uncollectedReleased: uncollectedStr,
            uncollectedExpired,
          },
        });

        await client.query(
          `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
           VALUES ($1, 'RESERVATION_COMPLETED', 'reservation', $2, 'Pickup completed', $3)`,
          [
            donation.created_by,
            reservationId,
            `Recipient confirmed receipt of ${actualStr} ${reservation.quantity_unit}.`,
          ]
        );

        return {
          id: updated.id,
          status: updated.status,
          donorReportedQuantity: updated.donor_reported_quantity,
          donorConfirmedHandoverAt: toIso(updated.donor_confirmed_handover_at),
          recipientConfirmedReceiptAt: toIso(updated.recipient_confirmed_receipt_at),
          collectedQuantity: updated.collected_quantity,
          uncollectedRemainder: uncollectedStr,
          uncollectedExpired,
        };
      }

      // Quantity mismatch -> transition to DISPUTED and notify donor, NGO, and admins (TDD §4.2)
      const nextStatus = assertReservationTransition(reservation.status, "OPEN_DISPUTE");
      const mismatchNote = `Quantity mismatch: donor reported ${reservation.donor_reported_quantity}, recipient reported ${body.actualQuantity.toFixed(3)}.${body.notes ? ` Note: ${body.notes}` : ""}`;

      const updRes = await client.query<RawReservationRow>(
        `UPDATE reservations
         SET status = $2,
             decision_by = $3,
             decision_at = statement_timestamp(),
             decision_reason = $4,
             updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit, status,
                   allocation_released, donor_reported_quantity,
                   donor_confirmed_handover_at, recipient_confirmed_receipt_at`,
        [reservationId, nextStatus, user.id, mismatchNote]
      );
      const updated = updRes.rows[0]!;

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, $2, 'DISPUTE_OPENED', $3, $4, $5::numeric(12,3), $6)`,
        [
          reservationId,
          user.id,
          reservation.status,
          nextStatus,
          body.actualQuantity.toFixed(3),
          mismatchNote,
        ]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: reservation.recipient_organization_id,
        action: "RESERVATION_DISPUTED_QUANTITY_MISMATCH",
        entityType: "reservation",
        entityId: reservationId,
        correlationId,
        reason: mismatchNote,
        afterSummary: {
          status: updated.status,
          donorReportedQuantity: reservation.donor_reported_quantity,
          recipientReportedQuantity: body.actualQuantity.toFixed(3),
        },
      });

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         SELECT u.id, 'DISPUTE_OPENED', 'reservation', $1, 'Collection quantity dispute opened', $2
         FROM user_profiles u
         WHERE u.id IN ($3, $4)
            OR (u.system_role IN ('ADMIN', 'SUPER_ADMIN') AND u.account_status = 'ACTIVE')`,
        [reservationId, mismatchNote, donation.created_by, reservation.requested_by]
      );

      return {
        id: updated.id,
        status: updated.status,
        donorReportedQuantity: updated.donor_reported_quantity,
        donorConfirmedHandoverAt: toIso(updated.donor_confirmed_handover_at),
        recipientConfirmedReceiptAt: null,
        collectedQuantity: updated.collected_quantity,
      };
    });
  }

  /**
   * Explicitly opens a dispute AFTER donor handover confirmation (TDD §4.4, ADR-027, T-35).
   * Lock order: donations -> reservations.
   */
  async openDispute(
    user: AuthenticatedUser,
    reservationId: string,
    body: z.infer<typeof OpenDisputeBodySchema>,
    correlationId: string = randomUUID()
  ) {
    const donationId = await this.findDonationId(reservationId);

    return this.withTx(correlationId, async (client) => {
      const donRes = await client.query<RawDonationRow>(
        `SELECT id, donor_organization_id, created_by, title, total_quantity,
                committed_quantity, collected_quantity, quantity_unit,
                collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0]!;

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit, status,
                allocation_released, donor_reported_quantity,
                donor_confirmed_handover_at, recipient_confirmed_receipt_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [reservationId, donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new AppException(404, "NOT_FOUND", "Reservation not found.");
      }

      const partyMem = user.memberships.find(
        (m) =>
          m.organizationId === donation.donor_organization_id ||
          m.organizationId === reservation.recipient_organization_id
      );
      if (!partyMem) {
        throw new AppException(
          403,
          "FORBIDDEN",
          "Only the donor or recipient organization may open a dispute on this reservation."
        );
      }

      if (!canOpenDispute(reservation.status, reservation.donor_confirmed_handover_at)) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "Disputes can only be opened after donor handover confirmation; cancel the reservation instead."
        );
      }

      const nextStatus = assertReservationTransition(reservation.status, "OPEN_DISPUTE");

      await client.query(
        `UPDATE reservations
         SET status = $2,
             decision_by = $3,
             decision_at = statement_timestamp(),
             decision_reason = $4,
             updated_at = statement_timestamp()
         WHERE id = $1`,
        [reservationId, nextStatus, user.id, body.reason]
      );

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status,
           observed_quantity, notes, evidence_object_key
         )
         VALUES ($1, $2, 'DISPUTE_OPENED', $3, $4, $5, $6, $7)`,
        [
          reservationId,
          user.id,
          reservation.status,
          nextStatus,
          body.observedQuantity !== undefined ? body.observedQuantity.toFixed(3) : null,
          body.reason,
          body.evidenceObjectKey ?? null,
        ]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: partyMem.organizationId,
        action: "RESERVATION_DISPUTE_OPENED",
        entityType: "reservation",
        entityId: reservationId,
        correlationId,
        reason: body.reason,
        beforeSummary: { status: reservation.status },
        afterSummary: { status: nextStatus, observedQuantity: body.observedQuantity ?? null },
      });

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         SELECT u.id, 'DISPUTE_OPENED', 'reservation', $1, 'Collection dispute opened', $2
         FROM user_profiles u
         WHERE u.id IN ($3, $4)
            OR (u.system_role IN ('ADMIN', 'SUPER_ADMIN') AND u.account_status = 'ACTIVE')`,
        [reservationId, body.reason, donation.created_by, reservation.requested_by]
      );

      return {
        id: reservationId,
        status: nextStatus,
        reason: body.reason,
      };
    });
  }
}
