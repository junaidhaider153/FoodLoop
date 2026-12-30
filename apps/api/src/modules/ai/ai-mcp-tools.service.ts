import { Inject, Injectable } from "@nestjs/common";
import { jsonSchema, tool, type ToolSet } from "ai";
import type pg from "pg";
import { DATABASE_POOL } from "../../database/database.module.js";

export interface ReadOnlyToolMetadata {
  name: string;
  description: string;
  readOnlyHint: true;
  destructiveHint: false;
  idempotentHint: true;
}

export interface FoodCategoryToolItem {
  id: string;
  displayName: string;
  requires15PctShelfLifeCheck: boolean;
}

export interface ListingUnclaimedSnapshot {
  donationId: string;
  title: string;
  categoryId: string;
  status: string;
  totalQuantity: number;
  committedQuantity: number;
  collectedQuantity: number;
  remainingQuantity: number;
  quantityUnit: string;
  autoAcceptVerifiedNgos: boolean;
  publishedAt: string | null;
  collectionDeadline: string;
  foodExpiryAt: string;
  areaPublicLabel: string;
  city: string;
}

export interface NearbyVerifiedNgosSummary {
  donationId: string;
  radiusKm: number;
  nearbyVerifiedNgoCount: number;
  citiesRepresented: string[];
}

@Injectable()
export class AiMcpToolsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * Authoritative tool registry metadata. Every tool exposed to the Phase 4 agent
   * MUST declare `readOnlyHint: true` and `destructiveHint: false` (ADR-012).
   */
  getToolMetadata(): ReadOnlyToolMetadata[] {
    return [
      {
        name: "listFoodCategories",
        description: "List approved FoodLoop food categories and 15% PFA shelf-life flags.",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
      {
        name: "getListingUnclaimedSnapshot",
        description:
          "Read stock counts, timing, and public area label for one listing owned by the caller's organization.",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
      {
        name: "listNearbyVerifiedNgosSummary",
        description:
          "Count verified, unexpired recipient NGOs within radiusKm of a donor listing using fuzzed public_location only.",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    ];
  }

  async listFoodCategories(): Promise<FoodCategoryToolItem[]> {
    const res = await this.pool.query<{
      id: string;
      display_name: string;
      requires_15pct_shelf_life_check: boolean;
    }>(
      `SELECT id, display_name, requires_15pct_shelf_life_check
       FROM food_categories
       ORDER BY id ASC`
    );
    return res.rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      requires15PctShelfLifeCheck: r.requires_15pct_shelf_life_check,
    }));
  }

  /**
   * Strictly scoped to `callerOrganizationId` (BOLA-proof). Never returns exact street address or PII.
   */
  async getListingUnclaimedSnapshot(
    callerOrganizationId: string,
    donationId: string
  ): Promise<ListingUnclaimedSnapshot | null> {
    const res = await this.pool.query<{
      id: string;
      title: string;
      category_id: string;
      status: string;
      total_quantity: string;
      committed_quantity: string;
      collected_quantity: string;
      quantity_unit: string;
      auto_accept_verified_ngos: boolean;
      published_at: Date | string | null;
      collection_deadline: Date | string;
      food_expiry_at: Date | string;
      area_public_label: string;
      city: string;
    }>(
      `SELECT d.id, d.title, d.category_id, d.status,
              d.total_quantity, d.committed_quantity, d.collected_quantity,
              d.quantity_unit, d.auto_accept_verified_ngos,
              d.published_at, d.collection_deadline, d.food_expiry_at,
              ol.area_public_label, ol.city
       FROM donations d
       JOIN organization_locations ol ON ol.id = d.pickup_location_id
       WHERE d.id = $1 AND d.donor_organization_id = $2`,
      [donationId, callerOrganizationId]
    );
    const row = res.rows[0];
    if (!row) return null;

    const total = Number(row.total_quantity);
    const committed = Number(row.committed_quantity);
    const collected = Number(row.collected_quantity);
    const toIso = (v: Date | string) => (v instanceof Date ? v.toISOString() : new Date(v).toISOString());

    return {
      donationId: row.id,
      title: row.title,
      categoryId: row.category_id,
      status: row.status,
      totalQuantity: total,
      committedQuantity: committed,
      collectedQuantity: collected,
      remainingQuantity: Math.max(0, Number((total - committed).toFixed(3))),
      quantityUnit: row.quantity_unit,
      autoAcceptVerifiedNgos: row.auto_accept_verified_ngos,
      publishedAt: row.published_at ? toIso(row.published_at) : null,
      collectionDeadline: toIso(row.collection_deadline),
      foodExpiryAt: toIso(row.food_expiry_at),
      areaPublicLabel: row.area_public_label,
      city: row.city,
    };
  }

  /**
   * Aggregate read-only summary using ONLY `public_location::geography` (ADR-009, ADR-010).
   * Never exposes NGO names, phones, emails, or shelter addresses.
   */
  async listNearbyVerifiedNgosSummary(
    callerOrganizationId: string,
    donationId: string,
    radiusKm = 10
  ): Promise<NearbyVerifiedNgosSummary | null> {
    const clampedRadiusKm = Math.max(1, Math.min(25, Number.isFinite(radiusKm) ? radiusKm : 10));
    const radiusMeters = clampedRadiusKm * 1000;

    // Verify caller owns the donation before executing the spatial query
    const ownRes = await this.pool.query<{ pickup_location_id: string }>(
      `SELECT pickup_location_id
       FROM donations
       WHERE id = $1 AND donor_organization_id = $2`,
      [donationId, callerOrganizationId]
    );
    const own = ownRes.rows[0];
    if (!own) return null;

    const ngoRes = await this.pool.query<{
      ngo_count: string;
      cities: string[] | null;
    }>(
      `SELECT COUNT(DISTINCT o.id)::text AS ngo_count,
              ARRAY_REMOVE(ARRAY_AGG(DISTINCT nl.city), NULL) AS cities
       FROM organizations o
       JOIN organization_locations nl
         ON nl.organization_id = o.id AND nl.is_primary = true AND nl.is_active = true
       JOIN organization_locations dl
         ON dl.id = $1
       WHERE o.type = 'RECIPIENT_NGO'
         AND o.verification_status = 'APPROVED'
         AND (o.verification_expires_at IS NULL OR o.verification_expires_at > statement_timestamp())
         AND ST_DWithin(nl.public_location::geography, dl.public_location::geography, $2)`,
      [own.pickup_location_id, radiusMeters]
    );

    const row = ngoRes.rows[0];
    return {
      donationId,
      radiusKm: clampedRadiusKm,
      nearbyVerifiedNgoCount: Number(row?.ngo_count ?? 0),
      citiesRepresented: Array.isArray(row?.cities) ? row.cities.sort() : [],
    };
  }

  /**
   * Builds a Vercel AI SDK read-only ToolSet scoped strictly to `callerOrganizationId`.
   */
  createScopedToolSet(callerOrganizationId: string): ToolSet {
    return {
      listFoodCategories: tool({
        description: "List approved FoodLoop food categories and 15% PFA shelf-life flags.",
        inputSchema: jsonSchema<Record<string, never>>({
          type: "object",
          properties: {},
          additionalProperties: false,
        }),
        execute: async () => this.listFoodCategories(),
      }),
      getListingUnclaimedSnapshot: tool({
        description:
          "Read stock counts, timing, and public area label for one listing owned by the caller's organization.",
        inputSchema: jsonSchema<{ donationId: string }>({
          type: "object",
          properties: {
            donationId: { type: "string", format: "uuid" },
          },
          required: ["donationId"],
          additionalProperties: false,
        }),
        execute: async ({ donationId }) => {
          const snapshot = await this.getListingUnclaimedSnapshot(callerOrganizationId, donationId);
          return snapshot ?? { error: "LISTING_NOT_FOUND_IN_ORG_SCOPE" };
        },
      }),
      listNearbyVerifiedNgosSummary: tool({
        description:
          "Count verified, unexpired recipient NGOs within radiusKm of a donor listing using fuzzed public_location only.",
        inputSchema: jsonSchema<{ donationId: string; radiusKm?: number }>({
          type: "object",
          properties: {
            donationId: { type: "string", format: "uuid" },
            radiusKm: { type: "number", minimum: 1, maximum: 25 },
          },
          required: ["donationId"],
          additionalProperties: false,
        }),
        execute: async ({ donationId, radiusKm }) => {
          const summary = await this.listNearbyVerifiedNgosSummary(
            callerOrganizationId,
            donationId,
            radiusKm ?? 10
          );
          return summary ?? { error: "LISTING_NOT_FOUND_IN_ORG_SCOPE" };
        },
      }),
    };
  }
}
