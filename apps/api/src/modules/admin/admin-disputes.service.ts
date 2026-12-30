import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  assertReservationTransition,
  type QuantityUnit,
  type ReservationStatus,
  type ResolveDisputeBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { mapDatabaseError } from "../reservations/reservation.errors.js";

const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const FRACTIONAL_UNITS: ReadonlySet<QuantityUnit> = new Set(["kg", "litre"]);

interface RawDisputeQueueRow {
  id: string;
  donation_id: string;
  donation_title: string;
  donor_organization_id: string;
  donor_display_name: string;
  recipient_organization_id: string;
  recipient_display_name: string;
  requested_quantity: string;
  donor_reported_quantity: string | null;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  status: ReservationStatus;
  allocation_released: boolean;
  donor_confirmed_handover_at: Date | string | null;
  recipient_confirmed_receipt_at: Date | string | null;
  decision_reason: string | null;
  collection_deadline: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawCollectionEventRow {
  id: string;
  reservation_id: string;
  actor_id: string | null;
  event_type: string;
  from_status: string | null;
  to_status: string;
  observed_quantity: string | null;
  notes: string | null;
  happened_at: Date | string;
}

interface RawDonationLockRow {
  id: string;
  donor_organization_id: string;
  created_by: string;
  title: string;
  total_quantity: string;
  committed_quantity: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  collection_deadline: Date | string;
}

interface RawReservationLockRow {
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

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toMilli(val: number | string): number {
  return Math.round(Number(val) * 1000);
}

@Injectable()
export class AdminDisputesService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly auditService: AuditService
  ) {}

  async listDisputes(params: { status?: string; page: number; pageSize: number }) {
    const filterStatus = params.status === "ALL" ? null : (params.status || "DISPUTED");
    const values: unknown[] = [];
    const whereClause = filterStatus
      ? (() => {
          values.push(filterStatus);
          return `WHERE r.status = $1::reservation_status`;
        })()
      : `WHERE EXISTS (
           SELECT 1 FROM collection_events ce
           WHERE ce.reservation_id = r.id AND ce.event_type IN ('DISPUTE_OPENED', 'DISPUTE_RESOLVED')
         )`;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM reservations r ${whereClause}`,
      values
    );

    const offset = (params.page - 1) * params.pageSize;
    const rowsRes = await this.pool.query<RawDisputeQueueRow>(
      `SELECT r.id, r.donation_id, d.title AS donation_title,
              d.donor_organization_id, donor_org.display_name AS donor_display_name,
              r.recipient_organization_id, recip_org.display_name AS recipient_display_name,
              r.requested_quantity, r.donor_reported_quantity, r.collected_quantity,
              r.quantity_unit, r.status, r.allocation_released,
              r.donor_confirmed_handover_at, r.recipient_confirmed_receipt_at,
              r.decision_reason, d.collection_deadline, r.created_at, r.updated_at
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       JOIN organizations donor_org ON donor_org.id = d.donor_organization_id
       JOIN organizations recip_org ON recip_org.id = r.recipient_organization_id
       ${whereClause}
       ORDER BY r.updated_at DESC, r.id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, params.pageSize, offset]
    );

    const reservationIds = rowsRes.rows.map((r) => r.id);
    const eventsByRes = new Map<string, RawCollectionEventRow[]>();
    if (reservationIds.length > 0) {
      const evRes = await this.pool.query<RawCollectionEventRow>(
        `SELECT id, reservation_id, actor_id, event_type, from_status, to_status,
                observed_quantity, notes, happened_at
         FROM collection_events
         WHERE reservation_id = ANY($1::uuid[])
         ORDER BY happened_at ASC, id ASC`,
        [reservationIds]
      );
      for (const ev of evRes.rows) {
        const list = eventsByRes.get(ev.reservation_id) ?? [];
        list.push(ev);
        eventsByRes.set(ev.reservation_id, list);
      }
    }

    return {
      page: params.page,
      pageSize: params.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        donationId: r.donation_id,
        donationTitle: r.donation_title,
        donorOrganizationId: r.donor_organization_id,
        donorDisplayName: r.donor_display_name,
        recipientOrganizationId: r.recipient_organization_id,
        recipientDisplayName: r.recipient_display_name,
        requestedQuantity: r.requested_quantity,
        donorReportedQuantity: r.donor_reported_quantity,
        collectedQuantity: r.collected_quantity,
        quantityUnit: r.quantity_unit,
        status: r.status,
        allocationReleased: r.allocation_released,
        donorConfirmedHandoverAt: toIso(r.donor_confirmed_handover_at),
        recipientConfirmedReceiptAt: toIso(r.recipient_confirmed_receipt_at),
        decisionReason: r.decision_reason,
        collectionDeadline: toIso(r.collection_deadline)!,
        createdAt: toIso(r.created_at)!,
        updatedAt: toIso(r.updated_at)!,
        events: (eventsByRes.get(r.id) ?? []).map((ev) => ({
          id: ev.id,
          actorId: ev.actor_id,
          eventType: ev.event_type,
          fromStatus: ev.from_status,
          toStatus: ev.to_status,
          observedQuantity: ev.observed_quantity,
          notes: ev.notes,
          createdAt: toIso(ev.happened_at)!,
        })),
      })),
    };
  }

  /**
   * Resolves a DISPUTED reservation to COMPLETED or CANCELLED (TDD §4.3, ADR-002).
   * Strict lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   */
  async resolveDispute(
    admin: AuthenticatedUser,
    reservationId: string,
    body: z.infer<typeof ResolveDisputeBodySchema>,
    correlationId: string = randomUUID()
  ) {
    const lookup = await this.pool.query<{ donation_id: string }>(
      `SELECT donation_id FROM reservations WHERE id = $1`,
      [reservationId]
    );
    const donationId = lookup.rows[0]?.donation_id;
    if (!donationId) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);

      // 1. Lock parent donation FIRST (ADR-002)
      const donRes = await client.query<RawDonationLockRow & { now_ts: Date | string }>(
        `SELECT id, donor_organization_id, created_by, title,
                total_quantity, committed_quantity, collected_quantity,
                quantity_unit, collection_deadline, statement_timestamp() AS now_ts
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [donationId]
      );
      const donation = donRes.rows[0]!;
      const nowMs = new Date(donation.now_ts).getTime();

      // 2. Lock reservation SECOND (ADR-002)
      const resQuery = await client.query<RawReservationLockRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, donor_reported_quantity,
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
      if (reservation.status !== "DISPUTED") {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          `Only DISPUTED reservations can be resolved (current status: ${reservation.status}).`
        );
      }

      if (body.outcome === "COMPLETED") {
        if (reservation.allocation_released) {
          throw new AppException(
            409,
            "INVALID_STATE_TRANSITION",
            "Cannot complete a disputed reservation whose allocation was already released."
          );
        }

        const finalQty = body.finalQuantity!;
        const finalMilli = toMilli(finalQty);
        const requestedMilli = toMilli(reservation.requested_quantity);
        if (finalMilli <= 0 || finalMilli > requestedMilli) {
          throw new AppException(
            422,
            "VALIDATION_ERROR",
            `finalQuantity (${finalQty}) must be > 0 and <= requested quantity (${reservation.requested_quantity}).`
          );
        }
        if (!FRACTIONAL_UNITS.has(reservation.quantity_unit) && !Number.isInteger(finalQty)) {
          throw new AppException(
            422,
            "VALIDATION_ERROR",
            `Counted unit "${reservation.quantity_unit}" requires a whole-number finalQuantity.`
          );
        }

        const nextStatus = assertReservationTransition(reservation.status, "RESOLVE_DISPUTE_COMPLETE");
        const uncollectedMilli = requestedMilli - finalMilli;
        const finalStr = (finalMilli / 1000).toFixed(3);
        const uncollectedStr = (uncollectedMilli / 1000).toFixed(3);

        await client.query(
          `UPDATE donations
           SET collected_quantity = collected_quantity + $2::numeric(12,3),
               committed_quantity = committed_quantity - $3::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [donationId, finalStr, uncollectedStr]
        );

        await client.query(
          `UPDATE reservations
           SET status = $2,
               collected_quantity = $3::numeric(12,3),
               recipient_confirmed_receipt_at = COALESCE(recipient_confirmed_receipt_at, statement_timestamp()),
               decision_by = $4,
               decision_at = statement_timestamp(),
               decision_reason = $5,
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [reservationId, nextStatus, finalStr, admin.id, body.reason]
        );

        await client.query(
          `INSERT INTO collection_events (
             reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
           )
           VALUES ($1, $2, 'DISPUTE_RESOLVED', 'DISPUTED', $3, $4::numeric(12,3), $5)`,
          [reservationId, admin.id, nextStatus, finalStr, body.reason]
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
          actorId: admin.id,
          organizationId: donation.donor_organization_id,
          action: "DISPUTE_RESOLVED_COMPLETED",
          entityType: "reservation",
          entityId: reservationId,
          correlationId,
          reason: body.reason,
          beforeSummary: {
            status: reservation.status,
            requestedQuantity: reservation.requested_quantity,
            donorReportedQuantity: reservation.donor_reported_quantity,
          },
          afterSummary: {
            status: nextStatus,
            collectedQuantity: finalStr,
            uncollectedReleased: uncollectedStr,
            uncollectedExpired,
          },
        });

        await this.notifyParties(client, {
          reservationId,
          donorUserId: donation.created_by,
          recipientUserId: reservation.requested_by,
          title: "Dispute resolved as COMPLETED",
          body: `Admin resolved dispute on "${donation.title}" as COMPLETED (${finalStr} ${reservation.quantity_unit}). Reason: ${body.reason}`,
          outcome: "COMPLETED",
          finalQuantity: finalStr,
        });

        await client.query("COMMIT");
        return {
          id: reservationId,
          status: nextStatus,
          collectedQuantity: finalStr,
          uncollectedRemainder: uncollectedStr,
          uncollectedExpired,
          allocationReleased: false,
          reason: body.reason,
        };
      }

      // outcome === "CANCELLED"
      const nextStatus = assertReservationTransition(reservation.status, "RESOLVE_DISPUTE_CANCEL");

      if (!reservation.allocation_released) {
        await client.query(
          `UPDATE donations
           SET committed_quantity = committed_quantity - $2::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [donationId, reservation.requested_quantity]
        );
      }

      await client.query(
        `UPDATE reservations
         SET status = $2,
             allocation_released = true,
             decision_by = $3,
             decision_at = statement_timestamp(),
             decision_reason = $4,
             updated_at = statement_timestamp()
         WHERE id = $1`,
        [reservationId, nextStatus, admin.id, body.reason]
      );

      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [reservationId]
      );

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, $2, 'DISPUTE_RESOLVED', 'DISPUTED', $3, 0.000, $4)`,
        [reservationId, admin.id, nextStatus, body.reason]
      );

      await this.auditService.record(client, {
        actorId: admin.id,
        organizationId: donation.donor_organization_id,
        action: "DISPUTE_RESOLVED_CANCELLED",
        entityType: "reservation",
        entityId: reservationId,
        correlationId,
        reason: body.reason,
        beforeSummary: {
          status: reservation.status,
          requestedQuantity: reservation.requested_quantity,
          allocationReleased: reservation.allocation_released,
        },
        afterSummary: {
          status: nextStatus,
          allocationReleased: true,
        },
      });

      await this.notifyParties(client, {
        reservationId,
        donorUserId: donation.created_by,
        recipientUserId: reservation.requested_by,
        title: "Dispute resolved as CANCELLED",
        body: `Admin resolved dispute on "${donation.title}" as CANCELLED. Reason: ${body.reason}`,
        outcome: "CANCELLED",
        finalQuantity: "0.000",
      });

      await client.query("COMMIT");
      return {
        id: reservationId,
        status: nextStatus,
        collectedQuantity: "0.000",
        allocationReleased: true,
        reason: body.reason,
      };
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      if (err instanceof AppException) {
        throw err;
      }
      throw mapDatabaseError(err, correlationId);
    } finally {
      client.release();
    }
  }

  private async notifyParties(
    client: pg.PoolClient,
    params: {
      reservationId: string;
      donorUserId: string;
      recipientUserId: string;
      title: string;
      body: string;
      outcome: "COMPLETED" | "CANCELLED";
      finalQuantity: string;
    }
  ): Promise<void> {
    const userIds = Array.from(new Set([params.donorUserId, params.recipientUserId]));
    for (const userId of userIds) {
      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'DISPUTE_RESOLVED', 'reservation', $2, $3, $4)`,
        [userId, params.reservationId, params.title, params.body]
      );
      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'EMAIL', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `dispute_resolved:${params.reservationId}:${userId}:EMAIL`,
          userId,
          JSON.stringify({
            event: "DISPUTE_RESOLVED",
            reservationId: params.reservationId,
            outcome: params.outcome,
            finalQuantity: params.finalQuantity,
            title: params.title,
            body: params.body,
          }),
        ]
      );
    }
  }
}
