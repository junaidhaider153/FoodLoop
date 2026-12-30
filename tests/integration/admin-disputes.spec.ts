import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { RateLimiterService } from "../../apps/api/src/modules/auth/rate-limit.guard.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

describe("Ticket T3.3 — Admin Dispute Resolution API (TDD §4.3)", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let rateLimiter: RateLimiterService;

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(pool)
      .overrideProvider(EMAIL_PROVIDER)
      .useValue({ sendEmail: async () => undefined })
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    rateLimiter = app.get(RateLimiterService);
  });

  beforeEach(async () => {
    rateLimiter.reset();
    await resetTestDatabase(pool);
  });

  afterAll(async () => {
    await app.close();
  });

  async function registerAndPromote(email: string, role?: "ADMIN") {
    rateLimiter.reset();
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword#123", fullName: email.split("@")[0] });
    expect(res.status).toBe(201);
    const userId = res.body.user.id as string;
    if (role) {
      await pool.query(`UPDATE user_profiles SET system_role = $2 WHERE id = $1`, [userId, role]);
    }
    return { token: res.body.accessToken as string, userId };
  }

  async function seedDisputedReservation(opts?: { requestedQty?: number; expiredDeadline?: boolean }) {
    const requestedQty = opts?.requestedQty ?? 40;
    const donor = await registerAndPromote(`donor.${randomUUID().slice(0, 6)}@disp.test`);
    const ngo = await registerAndPromote(`ngo.${randomUUID().slice(0, 6)}@disp.test`);
    const admin = await registerAndPromote(`admin.${randomUUID().slice(0, 6)}@disp.test`, "ADMIN");

    const donorOrg = await pool.query<{ id: string }>(
      `INSERT INTO organizations (type, legal_name, display_name, pfa_license_number, contact_phone, contact_email, verification_status, verified_at, verification_expires_at)
       VALUES ('FOOD_DONOR', 'Donor Legal', 'Lahore Kitchen', 'PFA-1', '+923001111111', 'd@t.test', 'APPROVED', NOW(), NOW() + interval '90 days')
       RETURNING id`
    );
    const ngoOrg = await pool.query<{ id: string }>(
      `INSERT INTO organizations (type, legal_name, display_name, pfa_license_number, pcc_registration_number, contact_phone, contact_email, verification_status, verified_at, verification_expires_at)
       VALUES ('RECIPIENT_NGO', 'NGO Legal', 'Hope Welfare', 'PFA-2', 'PCC-2', '+923002222222', 'n@t.test', 'APPROVED', NOW(), NOW() + interval '90 days')
       RETURNING id`
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
       VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE'), ($3, $4, 'ORG_ADMIN', 'ACTIVE')`,
      [donorOrg.rows[0]!.id, donor.userId, ngoOrg.rows[0]!.id, ngo.userId]
    );
    const loc = await pool.query<{ id: string }>(
      `INSERT INTO organization_locations (organization_id, city, area_public_label, exact_address, location, public_location)
       VALUES ($1, 'Lahore', 'Gulberg', 'Plot 10', ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326), ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326))
       RETURNING id`,
      [donorOrg.rows[0]!.id]
    );

    const deadlineExpr = opts?.expiredDeadline
      ? "NOW() - interval '10 minutes'"
      : "NOW() + interval '2 hours'";
    const don = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id, title,
         total_quantity, committed_quantity, collected_quantity, quantity_unit,
         storage_condition, packaging_condition, prepared_at, food_expiry_at, collection_deadline,
         donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Disputed Biryani',
         100.000, $4::numeric(12,3), 0.000, 'portion',
         'HOT_HELD_ABOVE_60C', 'Trays', NOW() - interval '1 hour',
         NOW() + interval '6 hours', ${deadlineExpr},
         NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donorOrg.rows[0]!.id, loc.rows[0]!.id, donor.userId, requestedQty.toFixed(3)]
    );

    const resRow = await pool.query<{ id: string }>(
      `INSERT INTO reservations (
         donation_id, recipient_organization_id, requested_by, requested_quantity,
         quantity_unit, status, donor_reported_quantity, donor_confirmed_handover_at,
         decision_reason
       )
       VALUES ($1, $2, $3, $4::numeric(12,3), 'portion', 'DISPUTED', $4::numeric(12,3), NOW() - interval '1 hour', 'Quantity mismatch reported')
       RETURNING id`,
      [don.rows[0]!.id, ngoOrg.rows[0]!.id, ngo.userId, requestedQty.toFixed(3)]
    );

    await pool.query(
      `INSERT INTO collection_events (reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes)
       VALUES ($1, $2, 'DISPUTE_OPENED', 'ACCEPTED', 'DISPUTED', 25.000, 'Mismatch 40 vs 25')`,
      [resRow.rows[0]!.id, ngo.userId]
    );

    return {
      donor,
      ngo,
      admin,
      donationId: don.rows[0]!.id,
      reservationId: resRow.rows[0]!.id,
    };
  }

  it("resolves a DISPUTED reservation as COMPLETED with partial reconciliation, immutable events & audit trail", async () => {
    const fx = await seedDisputedReservation({ requestedQty: 40 });

    // Non-admin blocked (403)
    const nonAdminList = await request(app.getHttpServer())
      .get("/api/v1/admin/disputes")
      .set("Authorization", `Bearer ${fx.ngo.token}`);
    expect(nonAdminList.status).toBe(403);

    // Admin views open dispute queue with event timeline
    const queue = await request(app.getHttpServer())
      .get("/api/v1/admin/disputes")
      .set("Authorization", `Bearer ${fx.admin.token}`);
    expect(queue.status).toBe(200);
    expect(queue.body.total).toBe(1);
    expect(queue.body.items[0].events).toHaveLength(1);
    expect(queue.body.items[0].donorReportedQuantity).toBe("40.000");

    // Validation: exceeding requestedQuantity (45 > 40) -> 422; fractional counted unit -> 422
    const overQty = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fx.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fx.admin.token}`)
      .send({ outcome: "COMPLETED", finalQuantity: 45, reason: "Invalid over-quantity" });
    expect(overQty.status).toBe(422);

    const fracQty = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fx.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fx.admin.token}`)
      .send({ outcome: "COMPLETED", finalQuantity: 25.5, reason: "Invalid fractional portions" });
    expect(fracQty.status).toBe(422);

    // Admin resolves as COMPLETED with 25/40 portions -> 15 returned to available stock
    const resolved = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fx.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fx.admin.token}`)
      .send({
        outcome: "COMPLETED",
        finalQuantity: 25,
        reason: "Both parties verified 25 portions handed over via delivery slip",
      });
    expect(resolved.status).toBe(200);
    expect(resolved.body.status).toBe("COMPLETED");
    expect(resolved.body.collectedQuantity).toBe("25.000");
    expect(resolved.body.uncollectedRemainder).toBe("15.000");

    // Verify DB accounting invariants + append-only events + audit + outbox
    const dbCheck = await pool.query<{
      don_committed: string;
      don_collected: string;
      res_status: string;
      res_collected: string;
      event_count: number;
      audit_count: number;
      outbox_count: number;
    }>(
      `SELECT d.committed_quantity::text AS don_committed,
              d.collected_quantity::text AS don_collected,
              r.status AS res_status,
              r.collected_quantity::text AS res_collected,
              (SELECT COUNT(*)::int FROM collection_events WHERE reservation_id = r.id) AS event_count,
              (SELECT COUNT(*)::int FROM audit_logs WHERE entity_id = r.id AND action = 'DISPUTE_RESOLVED_COMPLETED') AS audit_count,
              (SELECT COUNT(*)::int FROM notification_outbox WHERE event_key LIKE 'dispute_resolved:' || r.id || ':%') AS outbox_count
       FROM reservations r JOIN donations d ON d.id = r.donation_id
       WHERE r.id = $1`,
      [fx.reservationId]
    );
    expect(dbCheck.rows[0]).toEqual({
      don_committed: "25.000",
      don_collected: "25.000",
      res_status: "COMPLETED",
      res_collected: "25.000",
      event_count: 2, // original DISPUTE_OPENED preserved + new DISPUTE_RESOLVED appended
      audit_count: 1,
      outbox_count: 2, // donor + recipient email outbox rows
    });

    // Re-resolving an already-resolved dispute fails with 409
    const secondTry = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fx.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fx.admin.token}`)
      .send({ outcome: "CANCELLED", reason: "Attempted double resolve" });
    expect(secondTry.status).toBe(409);
  });

  it("resolves a DISPUTED reservation as CANCELLED, releasing committed stock once and appending UNCOLLECTED_EXPIRED on post-deadline completes", async () => {
    const fxCancel = await seedDisputedReservation({ requestedQty: 30 });

    const cancelled = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fxCancel.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fxCancel.admin.token}`)
      .send({
        outcome: "CANCELLED",
        reason: "Food spoiled in transit before receipt; cancelled by admin",
      });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("CANCELLED");
    expect(cancelled.body.allocationReleased).toBe(true);

    const donAfterCancel = await pool.query<{ committed: string; collected: string }>(
      `SELECT committed_quantity::text AS committed, collected_quantity::text AS collected
       FROM donations WHERE id = $1`,
      [fxCancel.donationId]
    );
    expect(donAfterCancel.rows[0]).toEqual({ committed: "0.000", collected: "0.000" });

    // Expired-deadline partial completion logs UNCOLLECTED_EXPIRED event
    const fxExpired = await seedDisputedReservation({ requestedQty: 20, expiredDeadline: true });
    const partialExp = await request(app.getHttpServer())
      .patch(`/api/v1/admin/disputes/${fxExpired.reservationId}/resolve`)
      .set("Authorization", `Bearer ${fxExpired.admin.token}`)
      .send({
        outcome: "COMPLETED",
        finalQuantity: 12,
        reason: "Only 12 portions usable past deadline",
      });
    expect(partialExp.status).toBe(200);
    expect(partialExp.body.uncollectedExpired).toBe(true);

    const expEvent = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM collection_events
       WHERE reservation_id = $1 AND event_type = 'UNCOLLECTED_EXPIRED'`,
      [fxExpired.reservationId]
    );
    expect(expEvent.rows[0]!.c).toBe(1);
  });
});
