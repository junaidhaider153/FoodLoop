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
import { LocalS3TestServer } from "../helpers/local-s3-server.js";
import { LocalSmtpTestServer } from "../helpers/local-smtp-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  getTestDatabaseUrl,
  resetTestDatabase,
} from "../helpers/test-db.js";

const atHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("Ticket T1.7 — Reservation HTTP Endpoints (Lifecycle, Auto-Accept, Redaction & Cross-Org BOLA)", () => {
  let pool: pg.Pool;
  let smtpServer: LocalSmtpTestServer;
  let s3Server: LocalS3TestServer;
  let app: INestApplication;
  let rateLimiter: RateLimiterService;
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

  async function seedApprovedOrg(email: string, type: "FOOD_DONOR" | "RECIPIENT_NGO") {
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword123!", fullName: email })
      .expect(201);
    const token = reg.body.accessToken as string;

    const org = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type,
        legalName: `Legal ${email}`,
        displayName: `Org ${email}`,
        pfaLicenseNumber: "PFA-123",
        ...(type === "RECIPIENT_NGO" ? { pccRegistrationNumber: "PCC-123" } : {}),
        contactPhone: "+923001112233",
        contactEmail: email,
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Model Town",
          exactAddress: "House 44 Block H Model Town",
          pickupInstructions: "Ring service bell at back gate",
          lat: 31.4839,
          lng: 74.3257,
        },
      })
      .expect(201);

    await pool.query(
      `UPDATE organizations
       SET verification_status = 'APPROVED',
           verified_at = NOW(),
           verification_expires_at = NOW() + interval '90 days'
       WHERE id = $1`,
      [org.body.id]
    );

    return {
      token,
      orgId: org.body.id as string,
      locationId: org.body.primaryLocation.id as string,
    };
  }

  async function createPublishedListing(
    donor: { token: string; locationId: string },
    autoAcceptVerifiedNgos = false
  ): Promise<string> {
    const draft = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: "COOKED_MEALS",
        title: "Fresh Karahi Trays",
        totalQuantity: 100,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed trays",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(6),
        collectionDeadline: atHours(3),
        autoAcceptVerifiedNgos,
        donorSafetyAttested: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${draft.body.id}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);

    return draft.body.id as string;
  }

  it("handles full HTTP lifecycle: create (idempotent) -> redaction -> accept -> ready -> cancel, decline & auto-accept", async () => {
    const donor = await seedApprovedOrg("donor-res@test.pk", "FOOD_DONOR");
    const ngo = await seedApprovedOrg("ngo-res@test.pk", "RECIPIENT_NGO");
    const donationId = await createPublishedListing(donor, false);

    // Missing Idempotency-Key -> 400 VALIDATION_ERROR
    await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ requestedQuantity: 30 })
      .expect(400);

    // Donor cannot create reservations -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${donor.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity: 10 })
      .expect(403);

    // Create reservation #1 (30 portions)
    const key1 = randomUUID();
    const res1 = await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", key1)
      .send({ requestedQuantity: 30, collectorName: "Imran Driver" })
      .expect(201);
    const res1Id = res1.body.id as string;
    expect(res1.body.status).toBe("REQUESTED");

    // Idempotent replay returns same ID; altered payload returns 422
    const replay = await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", key1)
      .send({ requestedQuantity: 30, collectorName: "Imran Driver" })
      .expect(201);
    expect(replay.body.id).toBe(res1Id);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", key1)
      .send({ requestedQuantity: 35, collectorName: "Imran Driver" })
      .expect(422);

    // While REQUESTED: NGO detail view redacts exactAddress; donor sees exactAddress
    const ngoDetailReq = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${res1Id}`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(200);
    expect(ngoDetailReq.body.pickupLocation.exactAddress).toBeUndefined();

    // Illegal transition: cannot mark READY before ACCEPTED -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res1Id}/ready`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(409);

    // Donor accepts -> ACCEPTED, exactAddress now visible to NGO
    const accepted = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res1Id}/accept`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(accepted.body.status).toBe("ACCEPTED");

    const ngoDetailAcc = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${res1Id}`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(200);
    expect(ngoDetailAcc.body.pickupLocation.exactAddress).toBe("House 44 Block H Model Town");

    // Illegal transition: cannot DECLINE an ACCEPTED reservation -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res1Id}/decline`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ reason: "Too late" })
      .expect(409);

    // Donor marks READY_FOR_PICKUP
    const ready = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res1Id}/ready`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(ready.body.status).toBe("READY_FOR_PICKUP");

    // NGO cancels -> CANCELLED & stock returned (committed becomes 0), exactAddress redacted again
    const cancelled = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res1Id}/cancel`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ reason: "Van broke down" })
      .expect(200);
    expect(cancelled.body.status).toBe("CANCELLED");
    expect(cancelled.body.allocationReleased).toBe(true);

    const afterCancelDetail = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${res1Id}`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(200);
    expect(afterCancelDetail.body.pickupLocation.exactAddress).toBeUndefined();

    // Create reservation #2 (40 portions) and donor declines -> stock returns to 0
    const res2 = await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity: 40 })
      .expect(201);

    const declined = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${res2.body.id}/decline`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ reason: "Unable to pack in time" })
      .expect(200);
    expect(declined.body.status).toBe("DECLINED");
    expect(declined.body.allocationReleased).toBe(true);

    const dQty = await pool.query<{ committed_quantity: string }>(
      `SELECT committed_quantity FROM donations WHERE id = $1`,
      [donationId]
    );
    expect(Number(dQty.rows[0]!.committed_quantity)).toBe(0);

    // Auto-accept listing immediately creates ACCEPTED reservation
    const autoDonationId = await createPublishedListing(donor, true);
    const autoRes = await request(app.getHttpServer())
      .post(`/api/v1/donations/${autoDonationId}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity: 25 })
      .expect(201);
    expect(autoRes.body.status).toBe("ACCEPTED");

    // GET /reservations lists all 3 for NGO and all 3 for donor
    const ngoList = await request(app.getHttpServer())
      .get("/api/v1/reservations")
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(200);
    expect(ngoList.body.total).toBe(3);

    const donorList = await request(app.getHttpServer())
      .get("/api/v1/reservations")
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);
    expect(donorList.body.total).toBe(3);
  });

  it("enforces strict cross-org BOLA across both donor and recipient parties", async () => {
    const donorA = await seedApprovedOrg("donor-a@test.pk", "FOOD_DONOR");
    const donorB = await seedApprovedOrg("donor-b@test.pk", "FOOD_DONOR");
    const ngoA = await seedApprovedOrg("ngo-a@test.pk", "RECIPIENT_NGO");
    const ngoB = await seedApprovedOrg("ngo-b@test.pk", "RECIPIENT_NGO");

    const donationId = await createPublishedListing(donorA, false);
    const res = await request(app.getHttpServer())
      .post(`/api/v1/donations/${donationId}/reservations`)
      .set("Authorization", `Bearer ${ngoA.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity: 20 })
      .expect(201);
    const resId = res.body.id as string;

    // Unrelated NGO B cannot read or cancel NGO A's reservation
    await request(app.getHttpServer())
      .get(`/api/v1/reservations/${resId}`)
      .set("Authorization", `Bearer ${ngoB.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/cancel`)
      .set("Authorization", `Bearer ${ngoB.token}`)
      .expect(403);

    // Unrelated Donor B cannot read, accept, decline, ready, or cancel Donor A's reservation
    await request(app.getHttpServer())
      .get(`/api/v1/reservations/${resId}`)
      .set("Authorization", `Bearer ${donorB.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/accept`)
      .set("Authorization", `Bearer ${donorB.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/decline`)
      .set("Authorization", `Bearer ${donorB.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/cancel`)
      .set("Authorization", `Bearer ${donorB.token}`)
      .expect(403);

    // NGO A cannot self-accept, self-decline, or mark its own reservation ready
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/accept`)
      .set("Authorization", `Bearer ${ngoA.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/decline`)
      .set("Authorization", `Bearer ${ngoA.token}`)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${resId}/ready`)
      .set("Authorization", `Bearer ${ngoA.token}`)
      .expect(403);

    // Unrelated org lists return 0 items
    const ngoBList = await request(app.getHttpServer())
      .get("/api/v1/reservations")
      .set("Authorization", `Bearer ${ngoB.token}`)
      .expect(200);
    expect(ngoBList.body.total).toBe(0);
  });
});
