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
import { ExpirySweepService } from "../../apps/worker/src/expiry/expiry-sweep.service.js";
import { LocalS3TestServer } from "../helpers/local-s3-server.js";
import { LocalSmtpTestServer } from "../helpers/local-smtp-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  getTestDatabaseUrl,
  resetTestDatabase,
} from "../helpers/test-db.js";

const atHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

describe("Ticket T2.3 — Delegated QR+PIN Two-Party Handover & Disputes (T-13, T-14, T-15, T-25, T-34, T-35)", () => {
  let pool: pg.Pool;
  let smtpServer: LocalSmtpTestServer;
  let s3Server: LocalS3TestServer;
  let app: INestApplication;
  let rateLimiter: RateLimiterService;
  let sweep: ExpirySweepService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(25);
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
    process.env.COLLECTION_TOKEN_HMAC_SECRET =
      "test-hmac-secret-0123456789abcdef0123456789abcdef0123456789abcdef";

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
    sweep = new ExpirySweepService(pool);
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
    rateLimiter.reset();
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
        pfaLicenseNumber: "PFA-1",
        ...(type === "RECIPIENT_NGO" ? { pccRegistrationNumber: "PCC-1" } : {}),
        contactPhone: "+923001112233",
        contactEmail: email,
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg",
          exactAddress: "Plot 12 Gulberg",
          lat: 31.51,
          lng: 74.34,
        },
      })
      .expect(201);

    await pool.query(
      `UPDATE organizations
       SET verification_status = 'APPROVED', verified_at = NOW(), verification_expires_at = NOW() + interval '90 days'
       WHERE id = $1`,
      [org.body.id]
    );

    return { token, orgId: org.body.id as string, locationId: org.body.primaryLocation.id as string };
  }

  async function createAcceptedReservation(
    donor: { token: string; locationId: string },
    ngo: { token: string },
    requestedQuantity = 40
  ) {
    const draft = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: "COOKED_MEALS",
        title: "Handover Trays",
        totalQuantity: 100,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Trays",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(8),
        collectionDeadline: atHours(4),
        autoAcceptVerifiedNgos: true,
        donorSafetyAttested: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${draft.body.id}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);

    const res = await request(app.getHttpServer())
      .post(`/api/v1/donations/${draft.body.id}/reservations`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity })
      .expect(201);

    return { donationId: draft.body.id as string, reservationId: res.body.id as string };
  }

  it("T-13, T-14, T-15, T-25 & T-35: enforces PIN lockout, two-party order, handover lock-in, dispute gate & partial reconciliation", async () => {
    const donor = await seedApprovedOrg("donor-h@test.pk", "FOOD_DONOR");
    const ngo = await seedApprovedOrg("ngo-h@test.pk", "RECIPIENT_NGO");
    const { donationId, reservationId } = await createAcceptedReservation(donor, ngo, 40);

    // Donor cannot issue pickup pass (only recipient NGO!)
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(403);

    // T-35: Neither party can open a dispute BEFORE donor handover confirmation
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/disputes`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ reason: "Trying to freeze stock early" })
      .expect(409);

    // T-25: Recipient cannot confirm receipt BEFORE donor confirms handover
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ actualQuantity: 40 })
      .expect(409);

    // Issue pass #1 -> verify raw token/PIN are NOT stored in DB (only HMAC hashes)
    const pass1 = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(201);
    expect(pass1.body.fallbackPin).toMatch(/^\d{6}$/);
    expect(pass1.body.qrToken.length).toBeGreaterThanOrEqual(32);

    const dbTok = await pool.query<{ qr_token_hash: string; fallback_pin_hash: string }>(
      `SELECT qr_token_hash, fallback_pin_hash FROM collection_tokens WHERE reservation_id = $1`,
      [reservationId]
    );
    expect(dbTok.rows[0]!.qr_token_hash).not.toBe(pass1.body.qrToken);
    expect(dbTok.rows[0]!.fallback_pin_hash).not.toBe(pass1.body.fallbackPin);

    // T-13: 5 wrong PIN attempts persist increment and revoke token permanently
    const wrongPin = pass1.body.fallbackPin === "000000" ? "999999" : "000000";
    for (let i = 0; i < 5; i++) {
      const bad = await request(app.getHttpServer())
        .post(`/api/v1/reservations/${reservationId}/collection/confirm`)
        .set("Authorization", `Bearer ${donor.token}`)
        .send({ fallbackPin: wrongPin, actualQuantity: 30 })
        .expect(403);
      expect(bad.body.error.code).toBe("COLLECTION_TOKEN_INVALID");
    }

    // Even the real PIN from pass1 is now rejected because pass1 was revoked on attempt #5!
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ fallbackPin: pass1.body.fallbackPin, actualQuantity: 30 })
      .expect(403);

    // NGO issues fresh pass #2; donor confirms partial handover (30 of 40) via fallbackPin
    const pass2 = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(201);

    const donorConf = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ fallbackPin: pass2.body.fallbackPin, actualQuantity: 30, notes: "30 portions packed" })
      .expect(200);

    // T-14: Still NOT COMPLETED after donor-only confirmation
    expect(donorConf.body.status).toBe("ACCEPTED");
    expect(Number(donorConf.body.collectedQuantity)).toBe(0);

    // T-25: After donor confirmation, CANCEL and POST /pickup-pass MUST return 409
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/cancel`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(409);

    // T-15: Recipient confirms matching 30 -> COMPLETED, collected += 30, committed -= 10 (10 returned to available pool!)
    const recipConf = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ actualQuantity: 30, notes: "Received 30 portions" })
      .expect(200);
    expect(recipConf.body.status).toBe("COMPLETED");
    expect(Number(recipConf.body.collectedQuantity)).toBe(30);

    const donQty = await pool.query<{ committed_quantity: string; collected_quantity: string }>(
      `SELECT committed_quantity, collected_quantity FROM donations WHERE id = $1`,
      [donationId]
    );
    expect(Number(donQty.rows[0]!.collected_quantity)).toBe(30);
    expect(Number(donQty.rows[0]!.committed_quantity)).toBe(30);
  });

  it("T-34 & mismatch dispute: donor confirm racing NGO cancel + expiry sweep yields single atomic outcome; quantity mismatch opens DISPUTED", async () => {
    const donor = await seedApprovedOrg("donor-r34@test.pk", "FOOD_DONOR");
    const ngo = await seedApprovedOrg("ngo-r34@test.pk", "RECIPIENT_NGO");

    // 1. T-34 race: donor confirm vs NGO cancel vs expiry sweep
    const race = await createAcceptedReservation(donor, ngo, 25);
    const pass = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${race.reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(201);

    await Promise.allSettled([
      request(app.getHttpServer())
        .post(`/api/v1/reservations/${race.reservationId}/collection/confirm`)
        .set("Authorization", `Bearer ${donor.token}`)
        .send({ qrToken: pass.body.qrToken, actualQuantity: 25 }),
      request(app.getHttpServer())
        .post(`/api/v1/reservations/${race.reservationId}/cancel`)
        .set("Authorization", `Bearer ${ngo.token}`)
        .send({ reason: "Cancel racing handover" }),
      sweep.runSweep(),
    ]);

    const raceRes = await pool.query<{
      status: string;
      allocation_released: boolean;
      donor_confirmed_handover_at: Date | null;
    }>(
      `SELECT status, allocation_released, donor_confirmed_handover_at FROM reservations WHERE id = $1`,
      [race.reservationId]
    );
    const raceDon = await pool.query<{ committed_quantity: string }>(
      `SELECT committed_quantity FROM donations WHERE id = $1`,
      [race.donationId]
    );
    const row = raceRes.rows[0]!;
    if (row.donor_confirmed_handover_at !== null) {
      // Donor confirm won -> stock still held (25), not released
      expect(row.allocation_released).toBe(false);
      expect(Number(raceDon.rows[0]!.committed_quantity)).toBe(25);
    } else {
      // Cancel won -> stock released exactly once (0)
      expect(row.status).toBe("CANCELLED");
      expect(row.allocation_released).toBe(true);
      expect(Number(raceDon.rows[0]!.committed_quantity)).toBe(0);
    }

    // 2. Quantity mismatch between donor (20) and recipient (15) -> transitions to DISPUTED
    const mm = await createAcceptedReservation(donor, ngo, 20);
    const passMm = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${mm.reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/reservations/${mm.reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${donor.token}`)
      .send({ qrToken: passMm.body.qrToken, actualQuantity: 20 })
      .expect(200);

    const mmResp = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${mm.reservationId}/collection/confirm`)
      .set("Authorization", `Bearer ${ngo.token}`)
      .send({ actualQuantity: 15, notes: "5 portions spilled in transit" })
      .expect(200);
    expect(mmResp.body.status).toBe("DISPUTED");
  });
});
