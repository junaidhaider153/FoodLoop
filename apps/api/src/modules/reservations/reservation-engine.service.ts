import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  CreateReservationBodySchema,
  assertReservationTransition,
  canCancelReservation,
  computeHoldExpiry,
  shouldReleaseAllocation,
  type QuantityUnit,
  type ReservationStatus,
} from "@foodloop/contracts";
import { DATABASE_POOL } from "../../database/database.module.js";
import { ReservationEngineError, mapDatabaseError } from "./reservation.errors.js";

/**
 * Policy constants matching configs/reservation_policy.yaml (Single Source of Truth).
 */
const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const MAX_ACTIVE_PENDING_HOLDS_PER_NGO = 3;
const MAX_OPEN_RESERVATIONS_PER_NGO = 5;
const FRACTIONAL_UNITS: ReadonlySet<QuantityUnit> = new Set(["kg", "litre"]);

export interface ReservationRecord {
  id: string;
  donationId: string;
  recipientOrganizationId: string;
  requestedBy: string;
  requestedQuantity: string;
  collectedQuantity: string;
  quantityUnit: QuantityUnit;
  status: ReservationStatus;
  allocationReleased: boolean;
  holdExpiresAt: string | null;
  donorReportedQuantity: string | null;
  donorConfirmedHandoverAt: string | null;
  recipientConfirmedReceiptAt: string | null;
  collectorName: string | null;
  collectorPhone: string | null;
  decisionBy: string | null;
  decisionAt: string | null;
  decisionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReservationInput {
  donationId: string;
  recipientOrganizationId: string;
  actorId: string;
  idempotencyKey: string;
  requestedQuantity: number | string;
  collectorName?: string;
  collectorPhone?: string;
  correlationId?: string;
  endpoint?: string;
}

export interface CreateReservationResult {
  status: number;
  replayed: boolean;
  reservation: ReservationRecord;
}

export interface AcceptReservationInput {
  donationId: string;
  reservationId: string;
  donorOrganizationId: string;
  actorId: string;
  correlationId?: string;
}

export interface CancelReservationInput {
  donationId: string;
  reservationId: string;
  actorOrganizationId: string;
  actorId: string;
  reason?: string;
  correlationId?: string;
}

export interface ExpireHoldInput {
  donationId: string;
  reservationId: string;
  reason?: string;
  correlationId?: string;
}

export interface ExpireHoldResult {
  expired: boolean;
  released: boolean;
  reservation: ReservationRecord | null;
}

export interface DeclineReservationInput {
  donationId: string;
  reservationId: string;
  donorOrganizationId: string;
  actorId: string;
  reason?: string;
  correlationId?: string;
}

export interface MarkReadyReservationInput {
  donationId: string;
  reservationId: string;
  donorOrganizationId: string;
  actorId: string;
  correlationId?: string;
}

export interface ReservationDetailDto extends ReservationRecord {
  donationTitle: string;
  donorOrganizationId: string;
  donorDisplayName: string;
  recipientDisplayName: string;
  collectionDeadline: string;
  foodExpiryAt: string;
  pickupLocation: {
    city: string;
    areaPublicLabel: string;
    publicLat: number;
    publicLng: number;
    exactAddress?: string;
    pickupInstructions?: string | null;
    lat?: number;
    lng?: number;
  };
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
  hold_expires_at: Date | string | null;
  donor_reported_quantity?: string | null;
  donor_confirmed_handover_at: Date | string | null;
  recipient_confirmed_receipt_at?: Date | string | null;
  collector_name: string | null;
  collector_phone: string | null;
  decision_by: string | null;
  decision_at: Date | string | null;
  decision_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawOrganizationRow {
  id: string;
  type: "FOOD_DONOR" | "RECIPIENT_NGO";
  verification_status: string;
  verification_expires_at: Date | string | null;
  now_ts: Date | string;
}

interface RawDonationRow {
  id: string;
  donor_organization_id: string;
  created_by: string;
  total_quantity: string;
  committed_quantity: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  status: string;
  food_expiry_at: Date | string;
  collection_deadline: Date | string;
  auto_accept_verified_ngos: boolean;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapReservationRow(row: RawReservationRow): ReservationRecord {
  return {
    id: row.id,
    donationId: row.donation_id,
    recipientOrganizationId: row.recipient_organization_id,
    requestedBy: row.requested_by,
    requestedQuantity: row.requested_quantity,
    collectedQuantity: row.collected_quantity,
    quantityUnit: row.quantity_unit,
    status: row.status,
    allocationReleased: row.allocation_released,
    holdExpiresAt: toIso(row.hold_expires_at),
    donorReportedQuantity: row.donor_reported_quantity ?? null,
    donorConfirmedHandoverAt: toIso(row.donor_confirmed_handover_at),
    recipientConfirmedReceiptAt: toIso(row.recipient_confirmed_receipt_at ?? null),
    collectorName: row.collector_name,
    collectorPhone: row.collector_phone,
    decisionBy: row.decision_by,
    decisionAt: toIso(row.decision_at),
    decisionReason: row.decision_reason,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

function toMilliUnits(value: number | string): number {
  return Math.round(Number(value) * 1000);
}

function formatNumeric3(value: number): string {
  return value.toFixed(3);
}

function isOrgCurrentlyApproved(org: RawOrganizationRow | undefined, nowMs: number): boolean {
  if (!org) return false;
  if (org.verification_status !== "APPROVED") return false;
  if (org.verification_expires_at !== null) {
    const expiresMs = new Date(org.verification_expires_at).getTime();
    if (expiresMs <= nowMs) return false;
  }
  return true;
}

function hashReservationRequest(payload: {
  donationId: string;
  recipientOrganizationId: string;
  requestedQuantity: number;
  collectorName: string | null;
  collectorPhone: string | null;
}): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

@Injectable()
export class ReservationEngineService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  private async withTransaction<T>(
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
        // Ignore rollback errors after fatal connection failure
      }
      throw mapDatabaseError(err, correlationId);
    } finally {
      client.release();
    }
  }

  /**
   * Core Algorithm 1 (TDD §2): Concurrency-safe, idempotent reservation creation.
   * Lock order: idempotency claim -> recipient organization (FOR NO KEY UPDATE) -> donation (FOR UPDATE) -> reservation insert.
   */
  async create(input: CreateReservationInput): Promise<CreateReservationResult> {
    const correlationId = input.correlationId ?? randomUUID();

    if (!input.idempotencyKey || input.idempotencyKey.trim().length === 0 || input.idempotencyKey.length > 128) {
      throw new ReservationEngineError(
        400,
        "VALIDATION_ERROR",
        "Idempotency-Key header is required (1-128 characters).",
        { correlationId }
      );
    }

    const parsed = CreateReservationBodySchema.safeParse({
      requestedQuantity: input.requestedQuantity,
      collectorName: input.collectorName,
      collectorPhone: input.collectorPhone,
    });
    if (!parsed.success) {
      throw new ReservationEngineError(
        400,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid reservation payload.",
        { correlationId }
      );
    }

    const endpoint = input.endpoint ?? `POST /donations/${input.donationId}/reservations`;
    const requestHash = hashReservationRequest({
      donationId: input.donationId,
      recipientOrganizationId: input.recipientOrganizationId,
      requestedQuantity: parsed.data.requestedQuantity,
      collectorName: parsed.data.collectorName ?? null,
      collectorPhone: parsed.data.collectorPhone ?? null,
    });

    return this.withTransaction(correlationId, async (client) => {
      // Step 0: Atomically claim idempotency key first (blocks parallel duplicate keys until first tx finishes)
      const claimRes = await client.query<{ id: string }>(
        `INSERT INTO idempotency_keys (key, actor_id, endpoint, request_hash, expires_at)
         VALUES ($1, $2, $3, $4, statement_timestamp() + interval '24 hours')
         ON CONFLICT (key, actor_id, endpoint) DO NOTHING
         RETURNING id`,
        [input.idempotencyKey, input.actorId, endpoint, requestHash]
      );

      // Step 1: If key already existed, verify payload hash & replay committed response
      if (claimRes.rowCount === 0) {
        const existingRes = await client.query<{
          request_hash: string;
          response_status: number | null;
          response_body: ReservationRecord | null;
        }>(
          `SELECT request_hash, response_status, response_body
           FROM idempotency_keys
           WHERE key = $1 AND actor_id = $2 AND endpoint = $3`,
          [input.idempotencyKey, input.actorId, endpoint]
        );

        const existing = existingRes.rows[0];
        if (!existing) {
          throw new ReservationEngineError(
            503,
            "RESOURCE_BUSY",
            "Concurrent idempotency state changed; please retry.",
            { correlationId, retryAfterSeconds: 1 }
          );
        }

        if (existing.request_hash !== requestHash) {
          throw new ReservationEngineError(
            422,
            "IDEMPOTENCY_PAYLOAD_MISMATCH",
            "Idempotency-Key was already used with a different request payload.",
            { correlationId }
          );
        }

        if (existing.response_status !== null && existing.response_body !== null) {
          return {
            status: existing.response_status,
            replayed: true,
            reservation: existing.response_body,
          };
        }

        throw new ReservationEngineError(
          503,
          "RESOURCE_BUSY",
          "Request with this Idempotency-Key is still in progress.",
          { correlationId, retryAfterSeconds: 1 }
        );
      }

      // Step 2: Lock recipient organization FIRST (anti-griefing hold cap & open reservation cap)
      const recipientOrgRes = await client.query<RawOrganizationRow>(
        `SELECT id, type, verification_status, verification_expires_at,
                statement_timestamp() AS now_ts
         FROM organizations
         WHERE id = $1
         FOR NO KEY UPDATE`,
        [input.recipientOrganizationId]
      );

      const recipientOrg = recipientOrgRes.rows[0];
      const recipientNowMs = recipientOrg ? new Date(recipientOrg.now_ts).getTime() : Date.now();
      if (!recipientOrg || recipientOrg.type !== "RECIPIENT_NGO") {
        throw new ReservationEngineError(
          403,
          "FORBIDDEN",
          "Only verified recipient organizations may create reservations.",
          { correlationId }
        );
      }
      if (!isOrgCurrentlyApproved(recipientOrg, recipientNowMs)) {
        throw new ReservationEngineError(
          403,
          "ORG_NOT_VERIFIED",
          "Recipient organization is not currently approved or verification has expired.",
          { correlationId }
        );
      }

      const holdsRes = await client.query<{ active_holds: number }>(
        `SELECT COUNT(*)::int AS active_holds
         FROM reservations
         WHERE recipient_organization_id = $1
           AND status = 'REQUESTED'
           AND allocation_released = false
           AND hold_expires_at > statement_timestamp()`,
        [input.recipientOrganizationId]
      );
      if ((holdsRes.rows[0]?.active_holds ?? 0) >= MAX_ACTIVE_PENDING_HOLDS_PER_NGO) {
        throw new ReservationEngineError(
          409,
          "HOLD_LIMIT_REACHED",
          `Recipient organization already holds ${MAX_ACTIVE_PENDING_HOLDS_PER_NGO} active pending reservation(s).`,
          { correlationId }
        );
      }

      const openRes = await client.query<{ open_reservations: number }>(
        `SELECT COUNT(*)::int AS open_reservations
         FROM reservations
         WHERE recipient_organization_id = $1
           AND allocation_released = false
           AND donor_confirmed_handover_at IS NULL
           AND (
             status IN ('ACCEPTED', 'READY_FOR_PICKUP')
             OR (status = 'REQUESTED' AND hold_expires_at > statement_timestamp())
           )`,
        [input.recipientOrganizationId]
      );
      if ((openRes.rows[0]?.open_reservations ?? 0) >= MAX_OPEN_RESERVATIONS_PER_NGO) {
        throw new ReservationEngineError(
          409,
          "HOLD_LIMIT_REACHED",
          `Recipient organization already has ${MAX_OPEN_RESERVATIONS_PER_NGO} open reservation(s).`,
          { correlationId }
        );
      }

      // Step 3: Lock parent donation row (strictly AFTER recipient organization)
      const donationRes = await client.query<RawDonationRow>(
        `SELECT id, donor_organization_id, created_by, total_quantity,
                committed_quantity, collected_quantity, quantity_unit, status,
                food_expiry_at, collection_deadline, auto_accept_verified_ngos
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [input.donationId]
      );

      const donation = donationRes.rows[0];
      if (!donation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Donation listing not found.", {
          correlationId,
        });
      }

      // Step 4: Fresh statement AFTER acquiring donation lock so statement_timestamp() reflects post-lock time (ADR-025, T-29)
      const donorOrgRes = await client.query<RawOrganizationRow>(
        `SELECT id, type, verification_status, verification_expires_at,
                statement_timestamp() AS now_ts
         FROM organizations
         WHERE id = $1`,
        [donation.donor_organization_id]
      );

      const donorOrg = donorOrgRes.rows[0];
      const postLockNow = donorOrg ? new Date(donorOrg.now_ts) : new Date();
      const postLockNowMs = postLockNow.getTime();

      if (!isOrgCurrentlyApproved(donorOrg, postLockNowMs)) {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          "Donor organization is no longer approved to fulfil reservations.",
          { correlationId }
        );
      }

      if (donation.status !== "PUBLISHED") {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          `Donation is in status ${donation.status} and cannot accept reservations.`,
          { correlationId }
        );
      }

      if (
        !FRACTIONAL_UNITS.has(donation.quantity_unit) &&
        !Number.isInteger(parsed.data.requestedQuantity)
      ) {
        throw new ReservationEngineError(
          400,
          "VALIDATION_ERROR",
          `Unit "${donation.quantity_unit}" requires a whole-number quantity.`,
          { correlationId }
        );
      }

      const foodExpiryAt = new Date(donation.food_expiry_at);
      const collectionDeadline = new Date(donation.collection_deadline);

      if (foodExpiryAt.getTime() <= postLockNowMs || collectionDeadline.getTime() <= postLockNowMs) {
        throw new ReservationEngineError(
          409,
          "LISTING_EXPIRED",
          "Donation collection window or food safety expiry has already passed.",
          { correlationId }
        );
      }

      const computedHoldExpiry = computeHoldExpiry(postLockNow, collectionDeadline);
      if (computedHoldExpiry === null) {
        throw new ReservationEngineError(
          409,
          "LISTING_EXPIRED",
          "Fewer than 3 minutes remain before the collection deadline.",
          { correlationId }
        );
      }

      const totalMilli = toMilliUnits(donation.total_quantity);
      const committedMilli = toMilliUnits(donation.committed_quantity);
      const reqMilli = toMilliUnits(parsed.data.requestedQuantity);
      if (committedMilli + reqMilli > totalMilli) {
        const remaining = ((totalMilli - committedMilli) / 1000).toFixed(
          FRACTIONAL_UNITS.has(donation.quantity_unit) ? 3 : 0
        );
        throw new ReservationEngineError(
          409,
          "INSUFFICIENT_QUANTITY",
          `Requested ${parsed.data.requestedQuantity} ${donation.quantity_unit}(s), but only ${remaining} remain available.`,
          { correlationId }
        );
      }

      // Step 5: Atomic conditional UPDATE on donations (defense-in-depth alongside FOR UPDATE + CHECK)
      const qtyStr = formatNumeric3(parsed.data.requestedQuantity);
      const updateRes = await client.query<{
        id: string;
        total_quantity: string;
        committed_quantity: string;
      }>(
        `UPDATE donations
         SET committed_quantity = committed_quantity + $2::numeric(12,3),
             updated_at = statement_timestamp()
         WHERE id = $1
           AND status = 'PUBLISHED'
           AND food_expiry_at > statement_timestamp()
           AND collection_deadline > statement_timestamp()
           AND committed_quantity + $2::numeric(12,3) <= total_quantity
         RETURNING id, total_quantity, committed_quantity`,
        [input.donationId, qtyStr]
      );

      if (updateRes.rowCount !== 1) {
        throw new ReservationEngineError(
          409,
          "LISTING_EXPIRED",
          "Donation is no longer eligible for reservation.",
          { correlationId }
        );
      }

      // Step 6: Insert reservation
      const initialStatus: ReservationStatus = donation.auto_accept_verified_ngos
        ? "ACCEPTED"
        : "REQUESTED";
      const holdExpiresAt = donation.auto_accept_verified_ngos ? null : computedHoldExpiry;

      const insertRes = await client.query<RawReservationRow>(
        `INSERT INTO reservations (
           donation_id, recipient_organization_id, requested_by,
           requested_quantity, quantity_unit, status, allocation_released,
           hold_expires_at, collector_name, collector_phone
         )
         VALUES ($1, $2, $3, $4::numeric(12,3), $5, $6, false, $7, $8, $9)
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit,
                   status, allocation_released, hold_expires_at,
                   donor_confirmed_handover_at, collector_name, collector_phone,
                   decision_by, decision_at, decision_reason, created_at, updated_at`,
        [
          input.donationId,
          input.recipientOrganizationId,
          input.actorId,
          qtyStr,
          donation.quantity_unit,
          initialStatus,
          holdExpiresAt,
          parsed.data.collectorName ?? null,
          parsed.data.collectorPhone ?? null,
        ]
      );

      const createdRow = insertRes.rows[0];
      if (!createdRow) {
        throw new ReservationEngineError(500, "INTERNAL_ERROR", "Failed to create reservation.", {
          correlationId,
        });
      }
      const reservation = mapReservationRow(createdRow);

      // Step 7: Append collection_events, audit_logs, notification_outbox, and commit idempotency response
      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, $2, 'STATE_TRANSITION', NULL, $3, $4::numeric(12,3), $5)`,
        [
          reservation.id,
          input.actorId,
          initialStatus,
          qtyStr,
          donation.auto_accept_verified_ngos ? "Auto-accepted verified NGO reservation" : "Reservation hold requested",
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id, after_summary
         )
         VALUES ($1, $2, 'RESERVATION_CREATED', 'reservation', $3, $4, $5::jsonb)`,
        [
          input.actorId,
          input.recipientOrganizationId,
          reservation.id,
          correlationId,
          JSON.stringify({
            donationId: reservation.donationId,
            requestedQuantity: reservation.requestedQuantity,
            status: reservation.status,
            holdExpiresAt: reservation.holdExpiresAt,
          }),
        ]
      );

      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'EMAIL', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `reservation_requested:${reservation.id}:${donation.created_by}:EMAIL`,
          donation.created_by,
          JSON.stringify({
            event: "RESERVATION_REQUESTED",
            reservationId: reservation.id,
            donationId: reservation.donationId,
            status: reservation.status,
            requestedQuantity: reservation.requestedQuantity,
            quantityUnit: reservation.quantityUnit,
          }),
        ]
      );

      await client.query(
        `UPDATE idempotency_keys
         SET response_status = 201, response_body = $4::jsonb
         WHERE key = $1 AND actor_id = $2 AND endpoint = $3`,
        [input.idempotencyKey, input.actorId, endpoint, JSON.stringify(reservation)]
      );

      return {
        status: 201,
        replayed: false,
        reservation,
      };
    });
  }

  /**
   * Donor accepts a pending REQUESTED reservation (TDD §2).
   * Lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   */
  async accept(input: AcceptReservationInput): Promise<ReservationRecord> {
    const correlationId = input.correlationId ?? randomUUID();

    return this.withTransaction(correlationId, async (client) => {
      // Lock donation FIRST (ADR-002)
      const donationRes = await client.query<RawDonationRow>(
        `SELECT id, donor_organization_id, created_by, total_quantity,
                committed_quantity, collected_quantity, quantity_unit, status,
                food_expiry_at, collection_deadline, auto_accept_verified_ngos
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [input.donationId]
      );
      const donation = donationRes.rows[0];
      if (!donation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Donation listing not found.", {
          correlationId,
        });
      }
      if (donation.donor_organization_id !== input.donorOrganizationId) {
        throw new ReservationEngineError(
          403,
          "FORBIDDEN",
          "Only the owning donor organization can accept reservations.",
          { correlationId }
        );
      }

      // Lock reservation SECOND (ADR-002)
      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, collector_name, collector_phone,
                decision_by, decision_at, decision_reason, created_at, updated_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [input.reservationId, input.donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Reservation not found.", {
          correlationId,
        });
      }

      // Post-lock statement checks both organizations & statement_timestamp() (ADR-024, ADR-025)
      const orgsRes = await client.query<RawOrganizationRow>(
        `SELECT id, type, verification_status, verification_expires_at,
                statement_timestamp() AS now_ts
         FROM organizations
         WHERE id IN ($1, $2)`,
        [donation.donor_organization_id, reservation.recipient_organization_id]
      );

      const postLockNowMs = orgsRes.rows[0] ? new Date(orgsRes.rows[0].now_ts).getTime() : Date.now();
      const donorOrg = orgsRes.rows.find((o) => o.id === donation.donor_organization_id);
      const recipientOrg = orgsRes.rows.find((o) => o.id === reservation.recipient_organization_id);

      if (!isOrgCurrentlyApproved(donorOrg, postLockNowMs) || !isOrgCurrentlyApproved(recipientOrg, postLockNowMs)) {
        throw new ReservationEngineError(
          403,
          "ORG_NOT_VERIFIED",
          "Both donor and recipient organizations must be currently approved.",
          { correlationId }
        );
      }

      let nextStatus: ReservationStatus;
      try {
        nextStatus = assertReservationTransition(reservation.status, "ACCEPT");
      } catch {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          `Cannot accept reservation in status ${reservation.status}.`,
          { correlationId }
        );
      }

      if (reservation.allocation_released) {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          "Reservation allocation has already been released.",
          { correlationId }
        );
      }

      if (
        reservation.hold_expires_at === null ||
        new Date(reservation.hold_expires_at).getTime() <= postLockNowMs
      ) {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          "Reservation hold has expired and can no longer be accepted.",
          { correlationId }
        );
      }

      if (donation.status !== "PUBLISHED") {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          `Donation is in status ${donation.status}.`,
          { correlationId }
        );
      }

      if (
        new Date(donation.food_expiry_at).getTime() <= postLockNowMs ||
        new Date(donation.collection_deadline).getTime() <= postLockNowMs
      ) {
        throw new ReservationEngineError(
          409,
          "LISTING_EXPIRED",
          "Donation collection deadline or food safety expiry has passed.",
          { correlationId }
        );
      }

      const updatedRes = await client.query<RawReservationRow>(
        `UPDATE reservations
         SET status = $2,
             hold_expires_at = NULL,
             decision_by = $3,
             decision_at = statement_timestamp(),
             updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit,
                   status, allocation_released, hold_expires_at,
                   donor_confirmed_handover_at, collector_name, collector_phone,
                   decision_by, decision_at, decision_reason, created_at, updated_at`,
        [reservation.id, nextStatus, input.actorId]
      );

      const updated = mapReservationRow(updatedRes.rows[0]!);

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity
         )
         VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3))`,
        [updated.id, input.actorId, reservation.status, nextStatus, updated.requestedQuantity]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           before_summary, after_summary
         )
         VALUES ($1, $2, 'RESERVATION_ACCEPTED', 'reservation', $3, $4, $5::jsonb, $6::jsonb)`,
        [
          input.actorId,
          input.donorOrganizationId,
          updated.id,
          correlationId,
          JSON.stringify({ status: reservation.status }),
          JSON.stringify({ status: updated.status }),
        ]
      );

      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'EMAIL', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `reservation_accepted:${updated.id}:${updated.requestedBy}:EMAIL`,
          updated.requestedBy,
          JSON.stringify({
            event: "RESERVATION_ACCEPTED",
            reservationId: updated.id,
            donationId: updated.donationId,
          }),
        ]
      );

      return updated;
    });
  }

  /**
   * Cancels a reservation and releases its committed stock exactly once (TDD §3).
   * Lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   */
  async cancel(input: CancelReservationInput): Promise<ReservationRecord> {
    const correlationId = input.correlationId ?? randomUUID();

    return this.withTransaction(correlationId, async (client) => {
      // Lock parent donation FIRST (ADR-002)
      const donationRes = await client.query<{ id: string; donor_organization_id: string }>(
        `SELECT id, donor_organization_id
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [input.donationId]
      );
      const donation = donationRes.rows[0];
      if (!donation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Donation listing not found.", {
          correlationId,
        });
      }

      // Lock reservation SECOND (ADR-002)
      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, collector_name, collector_phone,
                decision_by, decision_at, decision_reason, created_at, updated_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [input.reservationId, input.donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Reservation not found.", {
          correlationId,
        });
      }

      const isDonor = input.actorOrganizationId === donation.donor_organization_id;
      const isRecipient = input.actorOrganizationId === reservation.recipient_organization_id;
      if (!isDonor && !isRecipient) {
        throw new ReservationEngineError(
          403,
          "FORBIDDEN",
          "Only the donor or recipient organization may cancel this reservation.",
          { correlationId }
        );
      }

      if (!canCancelReservation(reservation.status, reservation.donor_confirmed_handover_at)) {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          "Reservation cannot be cancelled in its current state or after donor handover confirmation.",
          { correlationId }
        );
      }

      const nextStatus = assertReservationTransition(reservation.status, "CANCEL");

      let updatedRow: RawReservationRow = reservation;
      if (shouldReleaseAllocation(nextStatus) && !reservation.allocation_released) {
        await client.query(
          `UPDATE donations
           SET committed_quantity = committed_quantity - $2::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [input.donationId, reservation.requested_quantity]
        );

        const updatedRes = await client.query<RawReservationRow>(
          `UPDATE reservations
           SET status = $2,
               allocation_released = true,
               decision_by = $3,
               decision_at = statement_timestamp(),
               decision_reason = $4,
               updated_at = statement_timestamp()
           WHERE id = $1
           RETURNING id, donation_id, recipient_organization_id, requested_by,
                     requested_quantity, collected_quantity, quantity_unit,
                     status, allocation_released, hold_expires_at,
                     donor_confirmed_handover_at, collector_name, collector_phone,
                     decision_by, decision_at, decision_reason, created_at, updated_at`,
          [reservation.id, nextStatus, input.actorId, input.reason ?? null]
        );
        updatedRow = updatedRes.rows[0]!;
      }

      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [reservation.id]
      );

      const updated = mapReservationRow(updatedRow);

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3), $6)`,
        [
          updated.id,
          input.actorId,
          reservation.status,
          nextStatus,
          updated.requestedQuantity,
          input.reason ?? null,
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, before_summary, after_summary
         )
         VALUES ($1, $2, 'RESERVATION_CANCELLED', 'reservation', $3, $4, $5, $6::jsonb, $7::jsonb)`,
        [
          input.actorId,
          input.actorOrganizationId,
          updated.id,
          correlationId,
          input.reason ?? null,
          JSON.stringify({ status: reservation.status, allocationReleased: reservation.allocation_released }),
          JSON.stringify({ status: updated.status, allocationReleased: updated.allocationReleased }),
        ]
      );

      return updated;
    });
  }

  /**
   * Idempotently expires a lapsed REQUESTED hold or post-deadline no-show reservation (TDD §3, §5.1).
   * Lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   * Repeated calls on an already expired/terminal reservation are strict no-ops (T-10).
   */
  async expireHold(input: ExpireHoldInput): Promise<ExpireHoldResult> {
    const correlationId = input.correlationId ?? randomUUID();

    return this.withTransaction(correlationId, async (client) => {
      // Lock parent donation FIRST (ADR-002)
      const donationRes = await client.query<{
        id: string;
        collection_deadline: Date | string;
        food_expiry_at: Date | string;
      }>(
        `SELECT id, collection_deadline, food_expiry_at
         FROM donations
         WHERE id = $1
         FOR UPDATE`,
        [input.donationId]
      );
      const donation = donationRes.rows[0];
      if (!donation) {
        return { expired: false, released: false, reservation: null };
      }

      // Lock reservation SECOND (ADR-002)
      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, collector_name, collector_phone,
                decision_by, decision_at, decision_reason, created_at, updated_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [input.reservationId, input.donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        return { expired: false, released: false, reservation: null };
      }

      // Idempotent no-op if already released, handed over, or in any non-expirable state (T-10)
      if (
        reservation.allocation_released ||
        reservation.donor_confirmed_handover_at !== null ||
        !["REQUESTED", "ACCEPTED", "READY_FOR_PICKUP"].includes(reservation.status)
      ) {
        return {
          expired: false,
          released: false,
          reservation: mapReservationRow(reservation),
        };
      }

      // Evaluate post-lock statement_timestamp() (ADR-025)
      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();
      const deadlinePassed =
        new Date(donation.collection_deadline).getTime() <= nowMs ||
        new Date(donation.food_expiry_at).getTime() <= nowMs;
      const holdPassed =
        reservation.hold_expires_at !== null &&
        new Date(reservation.hold_expires_at).getTime() <= nowMs;

      const eligibleToExpire =
        reservation.status === "REQUESTED" ? holdPassed || deadlinePassed : deadlinePassed;

      if (!eligibleToExpire) {
        return {
          expired: false,
          released: false,
          reservation: mapReservationRow(reservation),
        };
      }

      const nextStatus = assertReservationTransition(reservation.status, "EXPIRE_HOLD");

      await client.query(
        `UPDATE donations
         SET committed_quantity = committed_quantity - $2::numeric(12,3),
             updated_at = statement_timestamp()
         WHERE id = $1`,
        [input.donationId, reservation.requested_quantity]
      );

      const updatedRes = await client.query<RawReservationRow>(
        `UPDATE reservations
         SET status = $2,
             allocation_released = true,
             decision_at = statement_timestamp(),
             decision_reason = $3,
             updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit,
                   status, allocation_released, hold_expires_at,
                   donor_confirmed_handover_at, collector_name, collector_phone,
                   decision_by, decision_at, decision_reason, created_at, updated_at`,
        [
          reservation.id,
          nextStatus,
          input.reason ?? (reservation.status === "REQUESTED" ? "Hold window expired" : "Accepted pickup no-show"),
        ]
      );

      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [reservation.id]
      );

      const updated = mapReservationRow(updatedRes.rows[0]!);
      const isNoShow = reservation.status !== "REQUESTED";

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, NULL, $2, $3, $4, $5::numeric(12,3), $6)`,
        [
          updated.id,
          isNoShow ? "NO_SHOW" : "STATE_TRANSITION",
          reservation.status,
          nextStatus,
          updated.requestedQuantity,
          updated.decisionReason,
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, before_summary, after_summary
         )
         VALUES (NULL, $1, 'RESERVATION_EXPIRED', 'reservation', $2, $3, $4, $5::jsonb, $6::jsonb)`,
        [
          updated.recipientOrganizationId,
          updated.id,
          correlationId,
          updated.decisionReason,
          JSON.stringify({ status: reservation.status, allocationReleased: false }),
          JSON.stringify({ status: updated.status, allocationReleased: true }),
        ]
      );

      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'WEB_PUSH', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `reservation_expired:${updated.id}:${updated.requestedBy}:WEB_PUSH`,
          updated.requestedBy,
          JSON.stringify({
            event: "RESERVATION_EXPIRED",
            reservationId: updated.id,
            donationId: updated.donationId,
            noShow: isNoShow,
          }),
        ]
      );

      return {
        expired: true,
        released: true,
        reservation: updated,
      };
    });
  }

  /**
   * Donor declines a pending REQUESTED reservation and releases committed stock once (TDD §3, T1.7).
   * Lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   */
  async decline(input: DeclineReservationInput): Promise<ReservationRecord> {
    const correlationId = input.correlationId ?? randomUUID();

    return this.withTransaction(correlationId, async (client) => {
      const donationRes = await client.query<{ id: string; donor_organization_id: string }>(
        `SELECT id, donor_organization_id FROM donations WHERE id = $1 FOR UPDATE`,
        [input.donationId]
      );
      const donation = donationRes.rows[0];
      if (!donation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Donation listing not found.", {
          correlationId,
        });
      }
      if (donation.donor_organization_id !== input.donorOrganizationId) {
        throw new ReservationEngineError(
          403,
          "FORBIDDEN",
          "Only the owning donor organization can decline reservations.",
          { correlationId }
        );
      }

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, collector_name, collector_phone,
                decision_by, decision_at, decision_reason, created_at, updated_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [input.reservationId, input.donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Reservation not found.", {
          correlationId,
        });
      }

      let nextStatus: ReservationStatus;
      try {
        nextStatus = assertReservationTransition(reservation.status, "DECLINE");
      } catch {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          `Cannot decline reservation in status ${reservation.status}.`,
          { correlationId }
        );
      }

      let updatedRow = reservation;
      if (shouldReleaseAllocation(nextStatus) && !reservation.allocation_released) {
        await client.query(
          `UPDATE donations
           SET committed_quantity = committed_quantity - $2::numeric(12,3),
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [input.donationId, reservation.requested_quantity]
        );
        const updRes = await client.query<RawReservationRow>(
          `UPDATE reservations
           SET status = $2,
               allocation_released = true,
               decision_by = $3,
               decision_at = statement_timestamp(),
               decision_reason = $4,
               updated_at = statement_timestamp()
           WHERE id = $1
           RETURNING id, donation_id, recipient_organization_id, requested_by,
                     requested_quantity, collected_quantity, quantity_unit,
                     status, allocation_released, hold_expires_at,
                     donor_confirmed_handover_at, collector_name, collector_phone,
                     decision_by, decision_at, decision_reason, created_at, updated_at`,
          [reservation.id, nextStatus, input.actorId, input.reason ?? null]
        );
        updatedRow = updRes.rows[0]!;
      }

      await client.query(
        `UPDATE collection_tokens
         SET revoked_at = statement_timestamp()
         WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
        [reservation.id]
      );

      const updated = mapReservationRow(updatedRow);

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
         )
         VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3), $6)`,
        [
          updated.id,
          input.actorId,
          reservation.status,
          nextStatus,
          updated.requestedQuantity,
          input.reason ?? null,
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           reason, before_summary, after_summary
         )
         VALUES ($1, $2, 'RESERVATION_DECLINED', 'reservation', $3, $4, $5, $6::jsonb, $7::jsonb)`,
        [
          input.actorId,
          input.donorOrganizationId,
          updated.id,
          correlationId,
          input.reason ?? null,
          JSON.stringify({ status: reservation.status }),
          JSON.stringify({ status: updated.status, allocationReleased: updated.allocationReleased }),
        ]
      );

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'RESERVATION_DECLINED', 'reservation', $2, 'Reservation declined', $3)`,
        [updated.requestedBy, updated.id, input.reason ?? "The donor declined your reservation request."]
      );

      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'EMAIL', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `reservation_declined:${updated.id}:${updated.requestedBy}:EMAIL`,
          updated.requestedBy,
          JSON.stringify({
            event: "RESERVATION_DECLINED",
            reservationId: updated.id,
            donationId: updated.donationId,
            reason: input.reason ?? null,
          }),
        ]
      );

      return updated;
    });
  }

  /**
   * Donor marks an ACCEPTED reservation READY_FOR_PICKUP (T1.7).
   * Lock order: donations (FOR UPDATE) -> reservations (FOR UPDATE).
   */
  async markReady(input: MarkReadyReservationInput): Promise<ReservationRecord> {
    const correlationId = input.correlationId ?? randomUUID();

    return this.withTransaction(correlationId, async (client) => {
      const donationRes = await client.query<{
        id: string;
        donor_organization_id: string;
        collection_deadline: Date | string;
        food_expiry_at: Date | string;
      }>(
        `SELECT id, donor_organization_id, collection_deadline, food_expiry_at
         FROM donations WHERE id = $1 FOR UPDATE`,
        [input.donationId]
      );
      const donation = donationRes.rows[0];
      if (!donation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Donation listing not found.", {
          correlationId,
        });
      }
      if (donation.donor_organization_id !== input.donorOrganizationId) {
        throw new ReservationEngineError(
          403,
          "FORBIDDEN",
          "Only the owning donor organization can mark reservations ready for pickup.",
          { correlationId }
        );
      }

      const resQuery = await client.query<RawReservationRow>(
        `SELECT id, donation_id, recipient_organization_id, requested_by,
                requested_quantity, collected_quantity, quantity_unit,
                status, allocation_released, hold_expires_at,
                donor_confirmed_handover_at, collector_name, collector_phone,
                decision_by, decision_at, decision_reason, created_at, updated_at
         FROM reservations
         WHERE id = $1 AND donation_id = $2
         FOR UPDATE`,
        [input.reservationId, input.donationId]
      );
      const reservation = resQuery.rows[0];
      if (!reservation) {
        throw new ReservationEngineError(404, "NOT_FOUND", "Reservation not found.", {
          correlationId,
        });
      }

      let nextStatus: ReservationStatus;
      try {
        nextStatus = assertReservationTransition(reservation.status, "MARK_READY");
      } catch {
        throw new ReservationEngineError(
          409,
          "INVALID_STATE_TRANSITION",
          `Cannot mark reservation ready from status ${reservation.status}.`,
          { correlationId }
        );
      }

      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const nowMs = new Date(nowRes.rows[0]!.now_ts).getTime();
      if (
        new Date(donation.collection_deadline).getTime() <= nowMs ||
        new Date(donation.food_expiry_at).getTime() <= nowMs
      ) {
        throw new ReservationEngineError(
          409,
          "LISTING_EXPIRED",
          "Donation collection window has passed.",
          { correlationId }
        );
      }

      const updRes = await client.query<RawReservationRow>(
        `UPDATE reservations
         SET status = $2, updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING id, donation_id, recipient_organization_id, requested_by,
                   requested_quantity, collected_quantity, quantity_unit,
                   status, allocation_released, hold_expires_at,
                   donor_confirmed_handover_at, collector_name, collector_phone,
                   decision_by, decision_at, decision_reason, created_at, updated_at`,
        [reservation.id, nextStatus]
      );
      const updated = mapReservationRow(updRes.rows[0]!);

      await client.query(
        `INSERT INTO collection_events (
           reservation_id, actor_id, event_type, from_status, to_status, observed_quantity
         )
         VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3))`,
        [updated.id, input.actorId, reservation.status, nextStatus, updated.requestedQuantity]
      );

      await client.query(
        `INSERT INTO audit_logs (
           actor_id, organization_id, action, entity_type, entity_id, correlation_id,
           before_summary, after_summary
         )
         VALUES ($1, $2, 'RESERVATION_READY_FOR_PICKUP', 'reservation', $3, $4, $5::jsonb, $6::jsonb)`,
        [
          input.actorId,
          input.donorOrganizationId,
          updated.id,
          correlationId,
          JSON.stringify({ status: reservation.status }),
          JSON.stringify({ status: updated.status }),
        ]
      );

      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'RESERVATION_READY', 'reservation', $2, 'Order ready for pickup', 'Your reserved food is packed and ready for collection.')`,
        [updated.requestedBy, updated.id]
      );

      return updated;
    });
  }

  async findReservationParent(
    reservationId: string
  ): Promise<{ donationId: string; donorOrganizationId: string; recipientOrganizationId: string } | null> {
    const res = await this.pool.query<{
      donation_id: string;
      donor_organization_id: string;
      recipient_organization_id: string;
    }>(
      `SELECT r.donation_id, d.donor_organization_id, r.recipient_organization_id
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       WHERE r.id = $1`,
      [reservationId]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      donationId: row.donation_id,
      donorOrganizationId: row.donor_organization_id,
      recipientOrganizationId: row.recipient_organization_id,
    };
  }

  async listForOrgs(params: {
    orgIds: string[];
    isAdmin: boolean;
    status?: string;
    donationId?: string;
    page: number;
    pageSize: number;
  }): Promise<{ page: number; pageSize: number; total: number; items: ReservationDetailDto[] }> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (!params.isAdmin) {
      if (params.orgIds.length === 0) {
        return { page: params.page, pageSize: params.pageSize, total: 0, items: [] };
      }
      conditions.push(
        `(r.recipient_organization_id = ANY($${idx}::uuid[]) OR d.donor_organization_id = ANY($${idx}::uuid[]))`
      );
      values.push(params.orgIds);
      idx++;
    }

    if (params.status) {
      conditions.push(`r.status = $${idx++}`);
      values.push(params.status);
    }
    if (params.donationId) {
      conditions.push(`r.donation_id = $${idx++}`);
      values.push(params.donationId);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (params.page - 1) * params.pageSize;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       ${whereSql}`,
      values
    );

    const rowsRes = await this.pool.query<
      RawReservationRow & {
        donation_title: string;
        donor_organization_id: string;
        donor_display_name: string;
        recipient_display_name: string;
        collection_deadline: Date | string;
        food_expiry_at: Date | string;
        city: string;
        area_public_label: string;
        exact_address: string;
        pickup_instructions: string | null;
        lat: number;
        lng: number;
        public_lat: number;
        public_lng: number;
      }
    >(
      `SELECT r.*, d.title AS donation_title, d.donor_organization_id,
              donor_org.display_name AS donor_display_name,
              recip_org.display_name AS recipient_display_name,
              d.collection_deadline, d.food_expiry_at,
              l.city, l.area_public_label, l.exact_address, l.pickup_instructions,
              ST_Y(l.location) AS lat, ST_X(l.location) AS lng,
              ST_Y(l.public_location) AS public_lat, ST_X(l.public_location) AS public_lng
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       JOIN organizations donor_org ON donor_org.id = d.donor_organization_id
       JOIN organizations recip_org ON recip_org.id = r.recipient_organization_id
       JOIN organization_locations l ON l.id = d.pickup_location_id
       ${whereSql}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...values, params.pageSize, offset]
    );

    const orgSet = new Set(params.orgIds);
    return {
      page: params.page,
      pageSize: params.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      items: rowsRes.rows.map((row) => {
        const isDonorOrAdmin = params.isAdmin || orgSet.has(row.donor_organization_id);
        const revealExact =
          isDonorOrAdmin || row.status === "ACCEPTED" || row.status === "READY_FOR_PICKUP";
        return {
          ...mapReservationRow(row),
          donationTitle: row.donation_title,
          donorOrganizationId: row.donor_organization_id,
          donorDisplayName: row.donor_display_name,
          recipientDisplayName: row.recipient_display_name,
          collectionDeadline: toIso(row.collection_deadline)!,
          foodExpiryAt: toIso(row.food_expiry_at)!,
          pickupLocation: {
            city: row.city,
            areaPublicLabel: row.area_public_label,
            publicLat: Number(row.public_lat),
            publicLng: Number(row.public_lng),
            ...(revealExact
              ? {
                  exactAddress: row.exact_address,
                  pickupInstructions: row.pickup_instructions,
                  lat: Number(row.lat),
                  lng: Number(row.lng),
                }
              : {}),
          },
        };
      }),
    };
  }

  async getDetailForOrgs(params: {
    reservationId: string;
    orgIds: string[];
    isAdmin: boolean;
  }): Promise<ReservationDetailDto> {
    const res = await this.pool.query<
      RawReservationRow & {
        donation_title: string;
        donor_organization_id: string;
        donor_display_name: string;
        recipient_display_name: string;
        collection_deadline: Date | string;
        food_expiry_at: Date | string;
        city: string;
        area_public_label: string;
        exact_address: string;
        pickup_instructions: string | null;
        lat: number;
        lng: number;
        public_lat: number;
        public_lng: number;
      }
    >(
      `SELECT r.*, d.title AS donation_title, d.donor_organization_id,
              donor_org.display_name AS donor_display_name,
              recip_org.display_name AS recipient_display_name,
              d.collection_deadline, d.food_expiry_at,
              l.city, l.area_public_label, l.exact_address, l.pickup_instructions,
              ST_Y(l.location) AS lat, ST_X(l.location) AS lng,
              ST_Y(l.public_location) AS public_lat, ST_X(l.public_location) AS public_lng
       FROM reservations r
       JOIN donations d ON d.id = r.donation_id
       JOIN organizations donor_org ON donor_org.id = d.donor_organization_id
       JOIN organizations recip_org ON recip_org.id = r.recipient_organization_id
       JOIN organization_locations l ON l.id = d.pickup_location_id
       WHERE r.id = $1`,
      [params.reservationId]
    );
    const row = res.rows[0];
    if (!row) {
      throw new ReservationEngineError(404, "NOT_FOUND", "Reservation not found.");
    }

    const orgSet = new Set(params.orgIds);
    const isDonor = orgSet.has(row.donor_organization_id);
    const isRecipient = orgSet.has(row.recipient_organization_id);
    if (!params.isAdmin && !isDonor && !isRecipient) {
      throw new ReservationEngineError(
        403,
        "FORBIDDEN",
        "You do not have permission to view this reservation."
      );
    }

    const revealExact =
      params.isAdmin || isDonor || row.status === "ACCEPTED" || row.status === "READY_FOR_PICKUP";

    return {
      ...mapReservationRow(row),
      donationTitle: row.donation_title,
      donorOrganizationId: row.donor_organization_id,
      donorDisplayName: row.donor_display_name,
      recipientDisplayName: row.recipient_display_name,
      collectionDeadline: toIso(row.collection_deadline)!,
      foodExpiryAt: toIso(row.food_expiry_at)!,
      pickupLocation: {
        city: row.city,
        areaPublicLabel: row.area_public_label,
        publicLat: Number(row.public_lat),
        publicLng: Number(row.public_lng),
        ...(revealExact
          ? {
              exactAddress: row.exact_address,
              pickupInstructions: row.pickup_instructions,
              lat: Number(row.lat),
              lng: Number(row.lng),
            }
          : {}),
      },
    };
  }
}
