import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import type { CreatePushSubscriptionBodySchema } from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";

const DEFAULT_ALERT_RADIUS_METERS = 10_000; // configs/geospatial.yaml: default_radius_meters

@Injectable()
export class NotificationsService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async listForUser(
    user: AuthenticatedUser,
    query: { unreadOnly: boolean; page: number; pageSize: number }
  ) {
    const unreadClause = query.unreadOnly ? "AND read_at IS NULL" : "";
    const offset = (query.page - 1) * query.pageSize;

    const countsRes = await this.pool.query<{ total: number; unread_count: number }>(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE read_at IS NULL)::int AS unread_count
       FROM notifications
       WHERE user_id = $1`,
      [user.id]
    );

    const rowsRes = await this.pool.query<{
      id: string;
      event_type: string;
      entity_type: string;
      entity_id: string;
      title: string;
      body: string;
      read_at: Date | null;
      created_at: Date;
    }>(
      `SELECT id, event_type, entity_type, entity_id, title, body, read_at, created_at
       FROM notifications
       WHERE user_id = $1 ${unreadClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $2 OFFSET $3`,
      [user.id, query.pageSize, offset]
    );

    return {
      page: query.page,
      pageSize: query.pageSize,
      total: countsRes.rows[0]?.total ?? 0,
      unreadCount: countsRes.rows[0]?.unread_count ?? 0,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        entityType: r.entity_type,
        entityId: r.entity_id,
        title: r.title,
        body: r.body,
        readAt: r.read_at ? r.read_at.toISOString() : null,
        createdAt: r.created_at.toISOString(),
      })),
    };
  }

  async markRead(user: AuthenticatedUser, notificationId: string) {
    const existing = await this.pool.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM notifications WHERE id = $1`,
      [notificationId]
    );
    const row = existing.rows[0];
    if (!row) {
      throw new AppException(404, "NOT_FOUND", "Notification not found.");
    }
    if (row.user_id !== user.id) {
      throw new AppException(403, "FORBIDDEN", "Cannot modify another user's notification.");
    }

    const updated = await this.pool.query<{ id: string; read_at: Date }>(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE id = $1
       RETURNING id, read_at`,
      [notificationId]
    );

    return {
      id: updated.rows[0]!.id,
      readAt: updated.rows[0]!.read_at.toISOString(),
    };
  }

  async registerPushSubscription(
    user: AuthenticatedUser,
    body: z.infer<typeof CreatePushSubscriptionBodySchema>
  ) {
    const res = await this.pool.query<{ id: string; endpoint: string; created_at: Date }>(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh_key, auth_key, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             p256dh_key = EXCLUDED.p256dh_key,
             auth_key = EXCLUDED.auth_key,
             user_agent = EXCLUDED.user_agent
       RETURNING id, endpoint, created_at`,
      [user.id, body.endpoint, body.keys.p256dh, body.keys.auth, body.userAgent ?? null]
    );

    return {
      id: res.rows[0]!.id,
      endpoint: res.rows[0]!.endpoint,
      createdAt: res.rows[0]!.created_at.toISOString(),
    };
  }

  /**
   * Enqueues nearby-NGO alerts atomically inside the listing publish DB transaction (TDD §5.3 & §6, ADR-023).
   * Writes ONLY in-app notifications + WEB_PUSH outbox rows (NEVER EMAIL) using ONLY snapped `public_location`.
   */
  async enqueueNearbyListingAlertsInTx(
    client: pg.PoolClient,
    params: {
      donationId: string;
      pickupLocationId: string;
      title: string;
      totalQuantity: string;
      quantityUnit: string;
    }
  ): Promise<number> {
    const locRes = await client.query<{ city: string; area_public_label: string }>(
      `SELECT city, area_public_label FROM organization_locations WHERE id = $1`,
      [params.pickupLocationId]
    );
    const areaLabel = locRes.rows[0]
      ? `${locRes.rows[0].area_public_label}, ${locRes.rows[0].city}`
      : "your area";

    const recipientsRes = await client.query<{ user_id: string }>(
      `SELECT DISTINCT m.user_id
       FROM organizations ngo
       JOIN organization_locations ngo_loc
         ON ngo_loc.organization_id = ngo.id AND ngo_loc.is_primary = true AND ngo_loc.is_active = true
       JOIN organization_locations donor_loc
         ON donor_loc.id = $1
       JOIN organization_members m
         ON m.organization_id = ngo.id AND m.member_status = 'ACTIVE'
       JOIN user_profiles u
         ON u.id = m.user_id AND u.account_status = 'ACTIVE'
       WHERE ngo.type = 'RECIPIENT_NGO'
         AND ngo.verification_status = 'APPROVED'
         AND (ngo.verification_expires_at IS NULL OR ngo.verification_expires_at > statement_timestamp())
         AND ST_DWithin(
               ngo_loc.public_location::geography,
               donor_loc.public_location::geography,
               $2
             )`,
      [params.pickupLocationId, DEFAULT_ALERT_RADIUS_METERS]
    );

    const bodyText = `${params.totalQuantity} ${params.quantityUnit} of ${params.title} available near ${areaLabel}.`;

    for (const r of recipientsRes.rows) {
      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         VALUES ($1, 'NEW_LISTING_NEARBY', 'donation', $2, $3, $4)`,
        [r.user_id, params.donationId, `New surplus nearby: ${params.title}`, bodyText]
      );

      // WEB_PUSH only — NO EMAIL for new-listing alerts (ADR-023, TDD §5.3)
      await client.query(
        `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
         VALUES ($1, 'WEB_PUSH', $2, $3::jsonb)
         ON CONFLICT (event_key) DO NOTHING`,
        [
          `new_listing_nearby:${params.donationId}:${r.user_id}:WEB_PUSH`,
          r.user_id,
          JSON.stringify({
            event: "NEW_LISTING_NEARBY",
            donationId: params.donationId,
            title: `New surplus nearby: ${params.title}`,
            body: bodyText,
            areaPublicLabel: areaLabel,
          }),
        ]
      );
    }

    return recipientsRes.rowCount ?? 0;
  }
}
