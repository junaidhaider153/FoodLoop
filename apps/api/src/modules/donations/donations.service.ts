import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  assertDonationTransition,
  assertReservationTransition,
  evaluatePfaShelfLife,
  shouldReleaseAllocation,
  type CreateDonationBodySchema,
  type DonationStatus,
  type FoodCategoryId,
  type QuantityUnit,
  type ReservationStatus,
  type StorageCondition,
  type UpdateDonationBodySchema,
  type WithdrawDonationBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser, UserOrgMembership } from "../auth/auth-provider.interface.js";
import { NotificationsService } from "../notifications/notifications.service.js";

const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const FRACTIONAL_UNITS: ReadonlySet<QuantityUnit> = new Set(["kg", "litre"]);

interface RawDonationRow {
  id: string;
  donor_organization_id: string;
  pickup_location_id: string;
  created_by: string;
  category_id: FoodCategoryId;
  title: string;
  description: string | null;
  total_quantity: string;
  committed_quantity: string;
  collected_quantity: string;
  quantity_unit: QuantityUnit;
  storage_condition: StorageCondition;
  packaging_condition: string;
  ingredients_summary: string | null;
  allergens: string[];
  prepared_at: Date | string;
  food_expiry_at: Date | string;
  collection_deadline: Date | string;
  auto_accept_verified_ngos: boolean;
  donor_safety_attested_at: Date | string | null;
  status: DonationStatus;
  published_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawLocationJoin {
  city: string;
  area_public_label: string;
  exact_address: string;
  pickup_instructions: string | null;
  lat: number;
  lng: number;
  public_lat: number;
  public_lng: number;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapDonationDto(
  row: RawDonationRow,
  location: RawLocationJoin | null,
  includeExactLocation: boolean
) {
  const total = Number(row.total_quantity);
  const committed = Number(row.committed_quantity);
  const available = Math.max(0, Math.round((total - committed) * 1000) / 1000);

  return {
    id: row.id,
    donorOrganizationId: row.donor_organization_id,
    pickupLocationId: row.pickup_location_id,
    createdBy: row.created_by,
    categoryId: row.category_id,
    title: row.title,
    description: row.description,
    totalQuantity: row.total_quantity,
    committedQuantity: row.committed_quantity,
    collectedQuantity: row.collected_quantity,
    availableQuantity: available.toFixed(3),
    quantityUnit: row.quantity_unit,
    storageCondition: row.storage_condition,
    packagingCondition: row.packaging_condition,
    ingredientsSummary: row.ingredients_summary,
    allergens: row.allergens ?? [],
    preparedAt: toIso(row.prepared_at)!,
    foodExpiryAt: toIso(row.food_expiry_at)!,
    collectionDeadline: toIso(row.collection_deadline)!,
    autoAcceptVerifiedNgos: row.auto_accept_verified_ngos,
    donorSafetyAttestedAt: toIso(row.donor_safety_attested_at),
    status: row.status,
    publishedAt: toIso(row.published_at),
    pickupLocation: location
      ? {
          city: location.city,
          areaPublicLabel: location.area_public_label,
          publicLat: Number(location.public_lat),
          publicLng: Number(location.public_lng),
          ...(includeExactLocation
            ? {
                exactAddress: location.exact_address,
                pickupInstructions: location.pickup_instructions,
                lat: Number(location.lat),
                lng: Number(location.lng),
              }
            : {}),
        }
      : null,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

@Injectable()
export class DonationsService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService
  ) {}

  private isAdmin(user: AuthenticatedUser): boolean {
    return user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN";
  }

  private getDonorMembership(user: AuthenticatedUser): UserOrgMembership {
    const donorMem = user.memberships.find((m) => m.organizationType === "FOOD_DONOR");
    if (!donorMem) {
      throw new AppException(403, "FORBIDDEN", "Only food donor organizations may manage donation listings.");
    }
    return donorMem;
  }

  private assertApprovedDonorMembership(user: AuthenticatedUser): UserOrgMembership {
    const donorMem = this.getDonorMembership(user);
    if (!donorMem.isCurrentlyApproved) {
      throw new AppException(
        403,
        "ORG_NOT_VERIFIED",
        "Donor organization must be currently approved and unexpired."
      );
    }
    return donorMem;
  }

  private validateDonationFields(params: {
    categoryId: FoodCategoryId;
    totalQuantity: number;
    quantityUnit: QuantityUnit;
    preparedAt: Date;
    foodExpiryAt: Date;
    collectionDeadline: Date;
    now: Date;
  }): void {
    if (!FRACTIONAL_UNITS.has(params.quantityUnit) && !Number.isInteger(params.totalQuantity)) {
      throw new AppException(
        422,
        "VALIDATION_ERROR",
        `Unit "${params.quantityUnit}" requires a whole-number quantity.`
      );
    }
    if (params.preparedAt.getTime() > params.now.getTime() + 5 * 60_000) {
      throw new AppException(422, "VALIDATION_ERROR", "preparedAt cannot be in the future.");
    }
    if (params.preparedAt.getTime() >= params.foodExpiryAt.getTime()) {
      throw new AppException(422, "VALIDATION_ERROR", "preparedAt must be earlier than foodExpiryAt.");
    }
    if (params.collectionDeadline.getTime() > params.foodExpiryAt.getTime()) {
      throw new AppException(
        422,
        "VALIDATION_ERROR",
        "collectionDeadline must be at or before foodExpiryAt."
      );
    }
    if (params.collectionDeadline.getTime() <= params.now.getTime()) {
      throw new AppException(422, "VALIDATION_ERROR", "collectionDeadline must be in the future.");
    }

    const shelf = evaluatePfaShelfLife(
      params.categoryId,
      params.preparedAt,
      params.foodExpiryAt,
      params.collectionDeadline
    );
    if (!shelf.meetsThreshold) {
      throw new AppException(
        422,
        "VALIDATION_ERROR",
        shelf.warningMessage ?? "Listing does not meet the 15% Punjab PFA remaining shelf-life minimum."
      );
    }
  }

  async listCategories() {
    const res = await this.pool.query<{
      id: string;
      display_name: string;
      requires_15pct_shelf_life_check: boolean;
      eligibility_notes: string | null;
    }>(
      `SELECT id, display_name, requires_15pct_shelf_life_check, eligibility_notes
       FROM food_categories
       ORDER BY id ASC`
    );
    return res.rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      requires15PctShelfLifeCheck: r.requires_15pct_shelf_life_check,
      eligibilityNotes: r.eligibility_notes,
    }));
  }

  private async loadLocation(locationId: string): Promise<RawLocationJoin | null> {
    const res = await this.pool.query<RawLocationJoin>(
      `SELECT city, area_public_label, exact_address, pickup_instructions,
              ST_Y(location) AS lat, ST_X(location) AS lng,
              ST_Y(public_location) AS public_lat, ST_X(public_location) AS public_lng
       FROM organization_locations
       WHERE id = $1`,
      [locationId]
    );
    return res.rows[0] ?? null;
  }

  async createDraft(
    user: AuthenticatedUser,
    body: z.infer<typeof CreateDonationBodySchema>,
    correlationId?: string
  ) {
    const donorMem = this.assertApprovedDonorMembership(user);

    // Ensure pickupLocationId belongs to this donor org (anti-BOLA)
    const locRes = await this.pool.query<{ id: string }>(
      `SELECT id FROM organization_locations
       WHERE id = $1 AND organization_id = $2 AND is_active = true`,
      [body.pickupLocationId, donorMem.organizationId]
    );
    if (locRes.rowCount === 0) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Pickup location does not belong to your donor organization."
      );
    }

    this.validateDonationFields({
      categoryId: body.categoryId,
      totalQuantity: body.totalQuantity,
      quantityUnit: body.quantityUnit,
      preparedAt: new Date(body.preparedAt),
      foodExpiryAt: new Date(body.foodExpiryAt),
      collectionDeadline: new Date(body.collectionDeadline),
      now: new Date(),
    });

    const client = await this.pool.connect();
    let created: RawDonationRow;
    try {
      await client.query("BEGIN");
      const insRes = await client.query<RawDonationRow>(
        `INSERT INTO donations (
           donor_organization_id, pickup_location_id, created_by, category_id,
           title, description, total_quantity, quantity_unit, storage_condition,
           packaging_condition, ingredients_summary, allergens,
           prepared_at, food_expiry_at, collection_deadline,
           auto_accept_verified_ngos, donor_safety_attested_at, status
         )
         VALUES (
           $1, $2, $3, $4,
           $5, $6, $7::numeric(12,3), $8, $9,
           $10, $11, $12::jsonb,
           $13, $14, $15,
           $16, NOW(), 'DRAFT'
         )
         RETURNING *`,
        [
          donorMem.organizationId,
          body.pickupLocationId,
          user.id,
          body.categoryId,
          body.title,
          body.description ?? null,
          body.totalQuantity.toFixed(3),
          body.quantityUnit,
          body.storageCondition,
          body.packagingCondition,
          body.ingredientsSummary ?? null,
          JSON.stringify(body.allergens ?? []),
          new Date(body.preparedAt),
          new Date(body.foodExpiryAt),
          new Date(body.collectionDeadline),
          body.autoAcceptVerifiedNgos,
        ]
      );
      created = insRes.rows[0]!;

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: donorMem.organizationId,
        action: "DONATION_DRAFT_CREATED",
        entityType: "donation",
        entityId: created.id,
        correlationId,
        afterSummary: {
          title: created.title,
          categoryId: created.category_id,
          totalQuantity: created.total_quantity,
          quantityUnit: created.quantity_unit,
          status: created.status,
        },
      });
      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore
      }
      throw err;
    } finally {
      client.release();
    }

    const loc = await this.loadLocation(created.pickup_location_id);
    return mapDonationDto(created, loc, true);
  }

  async listMine(
    user: AuthenticatedUser,
    query: { status?: string; page: number; pageSize: number }
  ) {
    const donorMem = this.getDonorMembership(user);
    const conditions = [`d.donor_organization_id = $1`];
    const values: unknown[] = [donorMem.organizationId];
    let idx = 2;

    if (query.status) {
      conditions.push(`d.status = $${idx++}`);
      values.push(query.status);
    }

    const whereSql = `WHERE ${conditions.join(" AND ")}`;
    const offset = (query.page - 1) * query.pageSize;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM donations d ${whereSql}`,
      values
    );

    const rowsRes = await this.pool.query<RawDonationRow & RawLocationJoin>(
      `SELECT d.*, l.city, l.area_public_label, l.exact_address, l.pickup_instructions,
              ST_Y(l.location) AS lat, ST_X(l.location) AS lng,
              ST_Y(l.public_location) AS public_lat, ST_X(l.public_location) AS public_lng
       FROM donations d
       JOIN organization_locations l ON l.id = d.pickup_location_id
       ${whereSql}
       ORDER BY d.created_at DESC, d.id DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...values, query.pageSize, offset]
    );

    return {
      page: query.page,
      pageSize: query.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      items: rowsRes.rows.map((r) => mapDonationDto(r, r, true)),
    };
  }

  async getById(user: AuthenticatedUser, donationId: string, correlationId?: string) {
    const res = await this.pool.query<RawDonationRow & RawLocationJoin>(
      `SELECT d.*, l.city, l.area_public_label, l.exact_address, l.pickup_instructions,
              ST_Y(l.location) AS lat, ST_X(l.location) AS lng,
              ST_Y(l.public_location) AS public_lat, ST_X(l.public_location) AS public_lng
       FROM donations d
       JOIN organization_locations l ON l.id = d.pickup_location_id
       WHERE d.id = $1`,
      [donationId]
    );
    const row = res.rows[0];
    if (!row) {
      throw new AppException(404, "NOT_FOUND", "Donation listing not found.");
    }

    const isOwner = user.memberships.some((m) => m.organizationId === row.donor_organization_id);
    const isAdmin = this.isAdmin(user);

    if (row.status === "DRAFT" && !isOwner && !isAdmin) {
      throw new AppException(403, "FORBIDDEN", "Draft listings are only visible to the owning donor.");
    }

    if (isOwner) {
      return mapDonationDto(row, row, true);
    }

    if (isAdmin) {
      await this.auditService.record(null, {
        actorId: user.id,
        organizationId: row.donor_organization_id,
        action: "ADMIN_DONATION_DETAIL_VIEWED",
        entityType: "donation",
        entityId: row.id,
        correlationId,
      });
      return mapDonationDto(row, row, true);
    }

    const ngoMem = user.memberships.find((m) => m.organizationType === "RECIPIENT_NGO");
    if (!ngoMem) {
      throw new AppException(403, "FORBIDDEN", "Only approved recipient organizations can view listings.");
    }
    if (!ngoMem.isCurrentlyApproved) {
      throw new AppException(
        403,
        "ORG_NOT_VERIFIED",
        "Recipient organization must be approved to view donation listings."
      );
    }

    // Reveal exact address ONLY if this NGO holds an ACCEPTED or READY_FOR_PICKUP reservation (ADR-010)
    const activeRes = await this.pool.query<{ id: string }>(
      `SELECT id FROM reservations
       WHERE donation_id = $1
         AND recipient_organization_id = $2
         AND status IN ('ACCEPTED', 'READY_FOR_PICKUP')
       LIMIT 1`,
      [donationId, ngoMem.organizationId]
    );
    const includeExact = (activeRes.rowCount ?? 0) > 0;
    return mapDonationDto(row, row, includeExact);
  }

  async update(
    user: AuthenticatedUser,
    donationId: string,
    body: z.infer<typeof UpdateDonationBodySchema>,
    correlationId?: string
  ) {
    const donorMem = this.assertApprovedDonorMembership(user);

    const client = await this.pool.connect();
    let updated: RawDonationRow;
    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);

      const curRes = await client.query<RawDonationRow>(
        `SELECT * FROM donations WHERE id = $1 FOR UPDATE`,
        [donationId]
      );
      const existing = curRes.rows[0];
      if (!existing) {
        throw new AppException(404, "NOT_FOUND", "Donation listing not found.");
      }
      if (existing.donor_organization_id !== donorMem.organizationId) {
        throw new AppException(403, "FORBIDDEN", "Only the owning donor organization may edit this listing.");
      }

      if (existing.status === "PUBLISHED") {
        // TDD §10: published listing allows edits ONLY to description
        const nonDescKeys = Object.keys(body).filter((k) => k !== "description");
        if (nonDescKeys.length > 0) {
          throw new AppException(
            409,
            "INVALID_STATE_TRANSITION",
            "Published listings only permit editing the description field."
          );
        }
        const updRes = await client.query<RawDonationRow>(
          `UPDATE donations
           SET description = $2, updated_at = statement_timestamp()
           WHERE id = $1
           RETURNING *`,
          [donationId, body.description ?? null]
        );
        updated = updRes.rows[0]!;
      } else if (existing.status === "DRAFT") {
        if (body.pickupLocationId) {
          const locRes = await client.query<{ id: string }>(
            `SELECT id FROM organization_locations
             WHERE id = $1 AND organization_id = $2 AND is_active = true`,
            [body.pickupLocationId, donorMem.organizationId]
          );
          if (locRes.rowCount === 0) {
            throw new AppException(403, "FORBIDDEN", "Pickup location does not belong to your donor organization.");
          }
        }

        const nextCategory = body.categoryId ?? existing.category_id;
        const nextTotalQty = body.totalQuantity ?? Number(existing.total_quantity);
        const nextUnit = body.quantityUnit ?? existing.quantity_unit;
        const nextPreparedAt = body.preparedAt ? new Date(body.preparedAt) : new Date(existing.prepared_at);
        const nextFoodExpiry = body.foodExpiryAt ? new Date(body.foodExpiryAt) : new Date(existing.food_expiry_at);
        const nextDeadline = body.collectionDeadline
          ? new Date(body.collectionDeadline)
          : new Date(existing.collection_deadline);

        const nowRes = await client.query<{ now_ts: Date | string }>(`SELECT statement_timestamp() AS now_ts`);
        this.validateDonationFields({
          categoryId: nextCategory,
          totalQuantity: nextTotalQty,
          quantityUnit: nextUnit,
          preparedAt: nextPreparedAt,
          foodExpiryAt: nextFoodExpiry,
          collectionDeadline: nextDeadline,
          now: new Date(nowRes.rows[0]!.now_ts),
        });

        const updRes = await client.query<RawDonationRow>(
          `UPDATE donations
           SET pickup_location_id = $2,
               category_id = $3,
               title = $4,
               description = $5,
               total_quantity = $6::numeric(12,3),
               quantity_unit = $7,
               storage_condition = $8,
               packaging_condition = $9,
               ingredients_summary = $10,
               allergens = $11::jsonb,
               prepared_at = $12,
               food_expiry_at = $13,
               collection_deadline = $14,
               auto_accept_verified_ngos = $15,
               updated_at = statement_timestamp()
           WHERE id = $1
           RETURNING *`,
          [
            donationId,
            body.pickupLocationId ?? existing.pickup_location_id,
            nextCategory,
            body.title ?? existing.title,
            body.description !== undefined ? body.description : existing.description,
            nextTotalQty.toFixed(3),
            nextUnit,
            body.storageCondition ?? existing.storage_condition,
            body.packagingCondition ?? existing.packaging_condition,
            body.ingredientsSummary !== undefined ? body.ingredientsSummary : existing.ingredients_summary,
            JSON.stringify(body.allergens ?? existing.allergens ?? []),
            nextPreparedAt,
            nextFoodExpiry,
            nextDeadline,
            body.autoAcceptVerifiedNgos ?? existing.auto_accept_verified_ngos,
          ]
        );
        updated = updRes.rows[0]!;
      } else {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          `Listings in status ${existing.status} cannot be edited.`
        );
      }

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: donorMem.organizationId,
        action: "DONATION_UPDATED",
        entityType: "donation",
        entityId: donationId,
        correlationId,
        afterSummary: { status: updated.status, title: updated.title },
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore
      }
      throw err;
    } finally {
      client.release();
    }

    const loc = await this.loadLocation(updated.pickup_location_id);
    return mapDonationDto(updated, loc, true);
  }

  /**
   * Publishes a DRAFT donation (TDD §9 & §10, T-01, T-32).
   * Takes FOR SHARE on donor organization BEFORE locking the donation so publishing cannot race suspension.
   * Revalidates donor approval, attestation, deadlines, unit integrality, and 15% PFA shelf-life at collection_deadline.
   */
  async publish(user: AuthenticatedUser, donationId: string, correlationId?: string) {
    const donorMem = this.getDonorMembership(user);

    const client = await this.pool.connect();
    let published: RawDonationRow;
    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);

      // TDD §9: Lock donor organization FOR SHARE before touching the donation
      const orgRes = await client.query<{
        id: string;
        verification_status: string;
        verification_expires_at: Date | string | null;
        now_ts: Date | string;
      }>(
        `SELECT id, verification_status, verification_expires_at,
                statement_timestamp() AS now_ts
         FROM organizations
         WHERE id = $1
         FOR SHARE`,
        [donorMem.organizationId]
      );
      const org = orgRes.rows[0];
      const orgNow = org ? new Date(org.now_ts) : new Date();
      const orgApproved =
        org?.verification_status === "APPROVED" &&
        (org.verification_expires_at === null ||
          new Date(org.verification_expires_at).getTime() > orgNow.getTime());

      if (!orgApproved) {
        throw new AppException(
          403,
          "ORG_NOT_VERIFIED",
          "Donor organization is not currently approved or verification has expired."
        );
      }

      const curRes = await client.query<RawDonationRow>(
        `SELECT * FROM donations WHERE id = $1 FOR UPDATE`,
        [donationId]
      );
      const donation = curRes.rows[0];
      if (!donation) {
        throw new AppException(404, "NOT_FOUND", "Donation listing not found.");
      }
      if (donation.donor_organization_id !== donorMem.organizationId) {
        throw new AppException(403, "FORBIDDEN", "Only the owning donor organization may publish this listing.");
      }

      let nextStatus: DonationStatus;
      try {
        nextStatus = assertDonationTransition(donation.status, "PUBLISH");
      } catch {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          `Cannot publish donation from status ${donation.status}.`
        );
      }

      if (!donation.donor_safety_attested_at) {
        throw new AppException(
          422,
          "VALIDATION_ERROR",
          "Donor safety attestation is required before publishing."
        );
      }

      // Post-lock statement_timestamp() revalidation (T-32)
      const nowRes = await client.query<{ now_ts: Date | string }>(
        `SELECT statement_timestamp() AS now_ts`
      );
      const now = new Date(nowRes.rows[0]!.now_ts);
      this.validateDonationFields({
        categoryId: donation.category_id,
        totalQuantity: Number(donation.total_quantity),
        quantityUnit: donation.quantity_unit,
        preparedAt: new Date(donation.prepared_at),
        foodExpiryAt: new Date(donation.food_expiry_at),
        collectionDeadline: new Date(donation.collection_deadline),
        now,
      });

      const updRes = await client.query<RawDonationRow>(
        `UPDATE donations
         SET status = $2,
             published_at = statement_timestamp(),
             updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING *`,
        [donationId, nextStatus]
      );
      published = updRes.rows[0]!;

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: donorMem.organizationId,
        action: "DONATION_PUBLISHED",
        entityType: "donation",
        entityId: donationId,
        correlationId,
        beforeSummary: { status: donation.status },
        afterSummary: { status: published.status, publishedAt: toIso(published.published_at) },
      });

      // Atomically enqueue nearby-NGO in-app + Web Push alerts inside publish transaction (TDD §5.3 & §6)
      await this.notificationsService.enqueueNearbyListingAlertsInTx(client, {
        donationId: published.id,
        pickupLocationId: published.pickup_location_id,
        title: published.title,
        totalQuantity: published.total_quantity,
        quantityUnit: published.quantity_unit,
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore
      }
      throw err;
    } finally {
      client.release();
    }

    const loc = await this.loadLocation(published.pickup_location_id);
    return mapDonationDto(published, loc, true);
  }

  /**
   * Withdraws a PUBLISHED donation (TDD §8 & T-24).
   * Lock order: donations -> reservations. Cancels all open unhanded-over reservations,
   * releases stock once, revokes passes, notifies NGOs, and leaves handed-over reservations untouched.
   */
  async withdraw(
    user: AuthenticatedUser,
    donationId: string,
    body: z.infer<typeof WithdrawDonationBodySchema>,
    correlationId?: string
  ) {
    const donorMem = this.getDonorMembership(user);

    const client = await this.pool.connect();
    let withdrawn: RawDonationRow;
    let cancelledReservations = 0;
    let preservedHandedOverReservations = 0;

    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);

      // Lock parent donation FIRST (ADR-002)
      const curRes = await client.query<RawDonationRow>(
        `SELECT * FROM donations WHERE id = $1 FOR UPDATE`,
        [donationId]
      );
      const donation = curRes.rows[0];
      if (!donation) {
        throw new AppException(404, "NOT_FOUND", "Donation listing not found.");
      }
      if (donation.donor_organization_id !== donorMem.organizationId) {
        throw new AppException(403, "FORBIDDEN", "Only the owning donor organization may withdraw this listing.");
      }

      let nextDonationStatus: DonationStatus;
      try {
        nextDonationStatus = assertDonationTransition(donation.status, "WITHDRAW");
      } catch {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          `Cannot withdraw donation from status ${donation.status}.`
        );
      }

      // Lock open reservations SECOND (ADR-002)
      const openRes = await client.query<{
        id: string;
        requested_by: string;
        requested_quantity: string;
        status: ReservationStatus;
        allocation_released: boolean;
        donor_confirmed_handover_at: Date | string | null;
      }>(
        `SELECT id, requested_by, requested_quantity, status,
                allocation_released, donor_confirmed_handover_at
         FROM reservations
         WHERE donation_id = $1
           AND status IN ('REQUESTED', 'ACCEPTED', 'READY_FOR_PICKUP')
         ORDER BY id ASC
         FOR UPDATE`,
        [donationId]
      );

      for (const r of openRes.rows) {
        if (r.donor_confirmed_handover_at !== null) {
          preservedHandedOverReservations += 1;
          continue;
        }
        const nextResStatus = assertReservationTransition(r.status, "CANCEL");
        if (shouldReleaseAllocation(nextResStatus) && !r.allocation_released) {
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
                 decision_by = $3,
                 decision_at = statement_timestamp(),
                 decision_reason = $4,
                 updated_at = statement_timestamp()
             WHERE id = $1`,
            [r.id, nextResStatus, user.id, `Listing withdrawn: ${body.reason}`]
          );
          await client.query(
            `UPDATE collection_tokens
             SET revoked_at = statement_timestamp()
             WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
            [r.id]
          );
          await client.query(
            `INSERT INTO collection_events (
               reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
             )
             VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3), $6)`,
            [r.id, user.id, r.status, nextResStatus, r.requested_quantity, `Listing withdrawn: ${body.reason}`]
          );
          await client.query(
            `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
             VALUES ($1, 'RESERVATION_CANCELLED', 'reservation', $2, $3, $4)`,
            [
              r.requested_by,
              r.id,
              "Donation withdrawn by donor",
              `The donor withdrew "${donation.title}": ${body.reason}`,
            ]
          );
          cancelledReservations += 1;
        }
      }

      const updRes = await client.query<RawDonationRow>(
        `UPDATE donations
         SET status = $2, updated_at = statement_timestamp()
         WHERE id = $1
         RETURNING *`,
        [donationId, nextDonationStatus]
      );
      withdrawn = updRes.rows[0]!;

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: donorMem.organizationId,
        action: "DONATION_WITHDRAWN",
        entityType: "donation",
        entityId: donationId,
        correlationId,
        reason: body.reason,
        beforeSummary: { status: donation.status },
        afterSummary: {
          status: withdrawn.status,
          cancelledReservations,
          preservedHandedOverReservations,
        },
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // ignore
      }
      throw err;
    } finally {
      client.release();
    }

    const loc = await this.loadLocation(withdrawn.pickup_location_id);
    return {
      ...mapDonationDto(withdrawn, loc, true),
      cancelledReservations,
      preservedHandedOverReservations,
    };
  }
}
