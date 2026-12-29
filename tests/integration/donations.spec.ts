import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type pg from "pg";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { RateLimiterService } from "../../apps/api/src/modules/auth/rate-limit.guard.js";
import { ReservationEngineService } from "../../apps/api/src/modules/reservations/reservation-engine.service.js";
import { LocalS3TestServer } from "../helpers/local-s3-server.js";
import { LocalSmtpTestServer } from "../helpers/local-smtp-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  getTestDatabaseUrl,
  resetTestDatabase,
} from "../helpers/test-db.js";

const atHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("Ticket T1.5 — Donor Listings API (T-01, T-24, T-32, 15% PFA Rule & Address Redaction)", () => {
  let pool: pg.Pool;
  let smtpServer: LocalSmtpTestServer;
  let s3Server: LocalS3TestServer;
  let app: INestApplication;
  let rateLimiter: RateLimiterService;
  let reservationEngine: ReservationEngineService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

    smtpServer = new LocalSmtpTestServer();
    const smtpPort = await smtpServer.start();
    s3Server = new LocalS3TestServer();
    const s3Endpoint = await s3Server.start();

    process.env.DATABASE_URL = getTestDatabaseUrl();
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(smtpPort);
    process.env.S3_ENDPOINT = s3Endpoint;
    process.env.WEB_ORIGIN = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "test-only-access-secret-0123456789abcdef0123456789abcdef";

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DATABASE_POOL)
      .useValue(pool)
      .compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();

    rateLimiter = app.get(RateLimiterService);
    reservationEngine = app.get(ReservationEngineService);
  });

  beforeEach(async () => {
    await resetTestDatabase(pool);
    smtpServer.clear();
    rateLimiter.reset();
  });

  afterAll(async () => {
    await app.close();
    await s3Server.stop();
    await smtpServer.stop();
    process.env = originalEnv;
  });

  async function seedAuthOrg(opts: {
    email: string;
    type: "FOOD_DONOR" | "RECIPIENT_NGO";
    approved?: boolean;
  }) {
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email: opts.email, password: "StrongPassword123!", fullName: "Test Actor" })
      .expect(201);
    const token = reg.body.accessToken as string;
    const userId = reg.body.user.id as string;

    const orgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type: opts.type,
        legalName: `Legal ${opts.email}`,
        displayName: `Org ${opts.email}`,
        pfaLicenseNumber: "PFA-2026-100",
        ...(opts.type === "RECIPIENT_NGO" ? { pccRegistrationNumber: "PCC-2026-100" } : {}),
        contactPhone: "+923001112233",
        contactEmail: opts.email,
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 99 Secret Kitchen Lane",
          lat: 31.5102,
          lng: 74.3441,
        },
      })
      .expect(201);

    const orgId = orgRes.body.id as string;
    const locationId = orgRes.body.primaryLocation.id as string;

    if (opts.approved !== false) {
      await pool.query(
        `UPDATE organizations
         SET verification_status = 'APPROVED',
             verified_at = NOW(),
             verification_expires_at = NOW() + interval '90 days'
         WHERE id = $1`,
        [orgId]
      );
    }

    return { token, userId, orgId, locationId };
  }

  it("T-01 & T-32: blocks unapproved/expired donor from creating or publishing, blocks stale/sub-15% drafts at publish time, and lists categories", async () => {
    const unverifiedDonor = await seedAuthOrg({
      email: "pending-donor@test.pk",
      type: "FOOD_DONOR",
      approved: false,
    });
    const donor = await seedAuthOrg({ email: "approved-donor@test.pk", type: "FOOD_DONOR" });

    // GET /categories lists all 7 Punjab categories
    const catRes = await request(app.getHttpServer())
      .get("/api/v1/categories")
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(catRes.body).toHaveLength(7);

    // T-01: Unverified donor cannot create a listing (403 ORG_NOT_VERIFIED)
    const unvCreate = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${unverifiedDonor.token}`)
      .send({
        pickupLocationId: unverifiedDonor.locationId,
        categoryId: "COOKED_MEALS",
        title: "Fresh Biryani",
        totalQuantity: 50,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed trays",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(6),
        collectionDeadline: atHours(3),
        donorSafetyAttested: true,
      })
      .expect(403);
    expect(unvCreate.body.error.code).toBe("ORG_NOT_VERIFIED");

    // Approved donor creates a BAKERY_FINISHED draft
    const draftRes = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: "BAKERY_FINISHED",
        title: "Assorted Bread Loaves",
        totalQuantity: 40,
        quantityUnit: "pack",
        storageCondition: "AMBIENT",
        packagingCondition: "Food-grade bags",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(9),
        collectionDeadline: atHours(6),
        donorSafetyAttested: true,
      })
      .expect(201);
    const draftId = draftRes.body.id as string;
    expect(draftRes.body.status).toBe("DRAFT");

    // T-32: Simulate draft whose shelf life slipped below 15% before publish -> publish blocked, stays DRAFT
    await pool.query(
      `UPDATE donations
       SET collection_deadline = food_expiry_at - interval '30 minutes'
       WHERE id = $1`,
      [draftId]
    );
    await request(app.getHttpServer())
      .post(`/api/v1/donations/${draftId}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(422);

    const stillDraft = await pool.query<{ status: string }>(
      `SELECT status FROM donations WHERE id = $1`,
      [draftId]
    );
    expect(stillDraft.rows[0]!.status).toBe("DRAFT");

    // Patch draft back to valid deadline (> 15% remaining)
    await request(app.getHttpServer())
      .patch(`/api/v1/donations/${draftId}`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ collectionDeadline: atHours(5) })
      .expect(200);

    // T-01: If donor verification expires before publish -> 403 ORG_NOT_VERIFIED, stays DRAFT
    await pool.query(
      `UPDATE organizations SET verification_expires_at = NOW() - interval '1 minute' WHERE id = $1`,
      [donor.orgId]
    );
    const expPub = await request(app.getHttpServer())
      .post(`/api/v1/donations/${draftId}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(403);
    expect(expPub.body.error.code).toBe("ORG_NOT_VERIFIED");

    // Restore donor approval -> publish succeeds!
    await pool.query(
      `UPDATE organizations SET verification_expires_at = NOW() + interval '90 days' WHERE id = $1`,
      [donor.orgId]
    );
    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/donations/${draftId}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(pubRes.body.status).toBe("PUBLISHED");

    // Published listing rejects non-description edits (409), permits description edit (200)
    await request(app.getHttpServer())
      .patch(`/api/v1/donations/${draftId}`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ totalQuantity: 80 })
      .expect(409);

    const descEdit = await request(app.getHttpServer())
      .patch(`/api/v1/donations/${draftId}`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ description: "Call back kitchen entrance on arrival." })
      .expect(200);
    expect(descEdit.body.description).toBe("Call back kitchen entrance on arrival.");

    // GET /donations/mine lists own donations
    const mineRes = await request(app.getHttpServer())
      .get("/api/v1/donations/mine")
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(mineRes.body.total).toBe(1);
    expect(mineRes.body.items[0].id).toBe(draftId);
  });

  it("T-24 & ADR-010: redacts exact address until ACCEPTED and withdraws listing cancelling only unhanded-over reservations", async () => {
    const donor = await seedAuthOrg({ email: "donor2@test.pk", type: "FOOD_DONOR" });
    const ngo1 = await seedAuthOrg({ email: "ngo1@test.pk", type: "RECIPIENT_NGO" });
    const ngo2 = await seedAuthOrg({ email: "ngo2@test.pk", type: "RECIPIENT_NGO" });

    const created = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: "COOKED_MEALS",
        title: "Daal Chawal Containers",
        totalQuantity: 100,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed foil containers",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(6),
        collectionDeadline: atHours(3),
        donorSafetyAttested: true,
      })
      .expect(201);
    const donationId = created.body.id as string;

    // Draft is invisible to NGO (403)
    await request(app.getHttpServer())
      .get(`/api/v1/donations/${donationId}`)
      .set("Authorization", `Bearer ${ngo1.token}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);

    // Before reservation ACCEPTED, NGO sees fuzzed coords only (no exactAddress)
    const preAcceptView = await request(app.getHttpServer())
      .get(`/api/v1/donations/${donationId}`)
      .set("Authorization", `Bearer ${ngo1.token}`)
      .expect(200);
    expect(preAcceptView.body.pickupLocation.exactAddress).toBeUndefined();
    expect(preAcceptView.body.pickupLocation.publicLat).toBeTypeOf("number");

    // NGO 1 creates REQUESTED hold (30 portions), NGO 2 creates & gets ACCEPTED + donor handover (40 portions)
    const r1 = await reservationEngine.create({
      donationId,
      recipientOrganizationId: ngo1.orgId,
      actorId: ngo1.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 30,
    });
    const r2 = await reservationEngine.create({
      donationId,
      recipientOrganizationId: ngo2.orgId,
      actorId: ngo2.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 40,
    });
    await reservationEngine.accept({
      donationId,
      reservationId: r2.reservation.id,
      donorOrganizationId: donor.orgId,
      actorId: donor.userId,
    });

    // After ACCEPTED, NGO 2 sees exactAddress; NGO 1 (still REQUESTED) still does NOT
    const ngo2View = await request(app.getHttpServer())
      .get(`/api/v1/donations/${donationId}`)
      .set("Authorization", `Bearer ${ngo2.token}`)
      .expect(200);
    expect(ngo2View.body.pickupLocation.exactAddress).toBe("Plot 99 Secret Kitchen Lane");

    const ngo1View = await request(app.getHttpServer())
      .get(`/api/v1/donations/${donationId}`)
      .set("Authorization", `Bearer ${ngo1.token}`)
      .expect(200);
    expect(ngo1View.body.pickupLocation.exactAddress).toBeUndefined();

    // Mark r2 as donor-confirmed handover, then withdraw the listing (T-24)
    await pool.query(
      `UPDATE reservations SET donor_confirmed_handover_at = NOW(), donor_reported_quantity = 40 WHERE id = $1`,
      [r2.reservation.id]
    );

    const withdrawRes = await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/withdraw`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ reason: "Cold-chain unit fault detected on remaining trays." })
      .expect(200);

    expect(withdrawRes.body.status).toBe("WITHDRAWN");
    expect(withdrawRes.body.cancelledReservations).toBe(1);
    expect(withdrawRes.body.preservedHandedOverReservations).toBe(1);
    expect(Number(withdrawRes.body.committedQuantity)).toBe(40);

    // Verify r1 cancelled + released, r2 preserved, and NGO 1 received in-app notification
    const r1Db = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [r1.reservation.id]
    );
    expect(r1Db.rows[0]).toEqual({ status: "CANCELLED", allocation_released: true });

    const r2Db = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [r2.reservation.id]
    );
    expect(r2Db.rows[0]).toEqual({ status: "ACCEPTED", allocation_released: false });

    const notifCount = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM notifications WHERE user_id = $1 AND entity_id = $2`,
      [ngo1.userId, r1.reservation.id]
    );
    expect(notifCount.rows[0]!.c).toBe(1);
  });
});
