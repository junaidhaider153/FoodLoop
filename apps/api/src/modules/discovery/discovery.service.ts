import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import type {
  FoodCategoryId,
  NearbyDonationsQuerySchema,
  QuantityUnit,
  StorageCondition,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";

interface RawNearbyRow {
  id: string;
  title: string;
  description: string | null;
  category_id: FoodCategoryId;
  quantity_unit: QuantityUnit;
  total_quantity: string;
  committed_quantity: string;
  available_quantity: string;
  storage_condition: StorageCondition;
  packaging_condition: string;
  allergens: string[];
  collection_deadline: Date | string;
  food_expiry_at: Date | string;
  auto_accept_verified_ngos: boolean;
  published_at: Date | string | null;
  donor_display_name: string;
  city: string;
  area_public_label: string;
  public_lat: number;
  public_lng: number;
  distance_meters: number;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class DiscoveryService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  private assertCanDiscover(user: AuthenticatedUser): void {
    if (user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN") {
      return;
    }
    const ngoMem = user.memberships.find((m) => m.organizationType === "RECIPIENT_NGO");
    if (!ngoMem) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only approved recipient organizations may search nearby surplus listings."
      );
    }
    if (!ngoMem.isCurrentlyApproved) {
      throw new AppException(
        403,
        "ORG_NOT_VERIFIED",
        "Recipient organization must be currently approved and unexpired to discover listings."
      );
    }
  }

  /**
   * PostGIS radius discovery strictly over snapped `public_location::geography` (ADR-009, ADR-010, ADR-017, TDD §6).
   * Private `location`, `exact_address`, and `pickup_instructions` are never read or returned.
   */
  async findNearby(
    user: AuthenticatedUser,
    query: z.infer<typeof NearbyDonationsQuerySchema>
  ) {
    this.assertCanDiscover(user);

    const minQty = (query.minAvailableQuantity ?? 0.001).toFixed(3);
    const values: unknown[] = [query.lng, query.lat, minQty, query.radiusMeters];
    let idx = 5;

    const categoryClause = query.categoryId
      ? (() => {
          values.push(query.categoryId);
          return `AND d.category_id = $${idx++}`;
        })()
      : "";

    let orderSql: string;
    switch (query.sort) {
      case "soonest_deadline":
        orderSql = "d.collection_deadline ASC, distance_meters ASC, d.id ASC";
        break;
      case "newest":
        orderSql = "d.published_at DESC NULLS LAST, d.id ASC";
        break;
      case "nearest":
      default:
        orderSql = "distance_meters ASC, d.collection_deadline ASC, d.id ASC";
        break;
    }

    const baseWhere = `
      FROM donations d
      JOIN organization_locations l ON l.id = d.pickup_location_id
      JOIN organizations o ON o.id = d.donor_organization_id
      WHERE d.status = 'PUBLISHED'
        AND o.verification_status = 'APPROVED'
        AND (o.verification_expires_at IS NULL OR o.verification_expires_at > NOW())
        AND d.food_expiry_at > NOW()
        AND d.collection_deadline > NOW()
        AND (d.total_quantity - d.committed_quantity) >= $3::numeric(12,3)
        AND ST_DWithin(
              l.public_location::geography,
              ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
              $4
            )
        ${categoryClause}
    `;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total ${baseWhere}`,
      values
    );

    const offset = (query.page - 1) * query.pageSize;
    const rowsRes = await this.pool.query<RawNearbyRow>(
      `SELECT d.id, d.title, d.description, d.category_id, d.quantity_unit,
              d.total_quantity, d.committed_quantity,
              (d.total_quantity - d.committed_quantity)::text AS available_quantity,
              d.storage_condition, d.packaging_condition, d.allergens,
              d.collection_deadline, d.food_expiry_at, d.auto_accept_verified_ngos,
              d.published_at,
              o.display_name AS donor_display_name,
              l.city, l.area_public_label,
              ST_Y(l.public_location) AS public_lat,
              ST_X(l.public_location) AS public_lng,
              ROUND(
                ST_Distance(
                  l.public_location::geography,
                  ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
                )
              )::int AS distance_meters
       ${baseWhere}
       ORDER BY ${orderSql}
       LIMIT $${idx++} OFFSET $${idx}`,
      [...values, query.pageSize, offset]
    );

    return {
      page: query.page,
      pageSize: query.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        categoryId: r.category_id,
        quantityUnit: r.quantity_unit,
        totalQuantity: r.total_quantity,
        availableQuantity: r.available_quantity,
        storageCondition: r.storage_condition,
        packagingCondition: r.packaging_condition,
        allergens: r.allergens ?? [],
        collectionDeadline: toIso(r.collection_deadline)!,
        foodExpiryAt: toIso(r.food_expiry_at)!,
        autoAcceptVerifiedNgos: r.auto_accept_verified_ngos,
        publishedAt: toIso(r.published_at),
        donorDisplayName: r.donor_display_name,
        city: r.city,
        areaPublicLabel: r.area_public_label,
        publicLat: Number(r.public_lat),
        publicLng: Number(r.public_lng),
        distanceMeters: Number(r.distance_meters),
      })),
    };
  }
}
