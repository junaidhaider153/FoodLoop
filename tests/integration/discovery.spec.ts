import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type pg from "pg";
import { fuzzPublicCoordinate } from "../../packages/contracts/src/index.js";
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

describe("Ticket T2.1 — PostGIS Discovery API GET /donations/nearby (T-17, T-22, T-27)", () => {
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

  async function seedOrg(opts: {
    email: string;
    type: "FOOD_DONOR" | "RECIPIENT_NGO";
    lat: number;
    lng: number;
    exactAddress?: string;
    status?: "APPROVED" | "UNDER_REVIEW" | "SUSPENDED";
    expiredVerification?: boolean;
  }) {
    rateLimiter.reset();
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email: opts.email, password: "StrongPassword123!", fullName: opts.email })
      .expect(201);
    const token = reg.body.accessToken as string;
    const userId = reg.body.user.id as string;

    const org = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type: opts.type,
        legalName: `Legal ${opts.email}`,
        displayName: `Org ${opts.email}`,
        pfaLicenseNumber: "PFA-1",
        ...(opts.type === "RECIPIENT_NGO" ? { pccRegistrationNumber: "PCC-1" } : {}),
        contactPhone: "+923001112233",
        contactEmail: opts.email,
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: opts.exactAddress ?? "Plot 88 Private Back Alley",
          lat: opts.lat,
          lng: opts.lng,
        },
      })
      .expect(201);

    const verificationStatus = opts.status ?? "APPROVED";
    const expiresExpr = opts.expiredVerification
      ? "NOW() - interval '1 hour'"
      : "NOW() + interval '90 days'";
    await pool.query(
      `UPDATE organizations
       SET verification_status = $2::verification_status,
           verified_at = CASE WHEN $2::text = 'APPROVED' THEN NOW() ELSE NULL END,
           verification_expires_at = ${expiresExpr}
       WHERE id = $1`,
      [org.body.id, verificationStatus]
    );

    return {
      token,
      userId,
      orgId: org.body.id as string,
      locationId: org.body.primaryLocation.id as string,
    };
  }

  async function publishListing(
    donor: { token: string; locationId: string },
    title: string,
    opts?: { categoryId?: string; totalQuantity?: number; deadlineHours?: number }
  ): Promise<string> {
    const draft = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: opts?.categoryId ?? "COOKED_MEALS",
        title,
        totalQuantity: opts?.totalQuantity ?? 50,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed trays",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(10),
        collectionDeadline: atHours(opts?.deadlineHours ?? 3),
        donorSafetyAttested: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${draft.body.id}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);

    return draft.body.id as string;
  }

  it("T-17 & T-27: returns only valid in-radius listings from approved unexpired donors with ~400m fuzzed coords and zero exactAddress", async () => {
    const ngo = await seedOrg({ email: "ngo-disc@test.pk", type: "RECIPIENT_NGO", lat: 31.51, lng: 74.344 });
    const unverifiedNgo = await seedOrg({
      email: "ngo-unv@test.pk",
      type: "RECIPIENT_NGO",
      lat: 31.51,
      lng: 74.344,
      status: "UNDER_REVIEW",
    });

    const nearDonor = await seedOrg({ email: "near@test.pk", type: "FOOD_DONOR", lat: 31.5102, lng: 74.3441 });
    const farDonor = await seedOrg({ email: "far@test.pk", type: "FOOD_DONOR", lat: 31.95, lng: 74.85 }); // > 60km away
    const suspendedDonor = await seedOrg({ email: "susp@test.pk", type: "FOOD_DONOR", lat: 31.5105, lng: 74.3442 });
    const expiredDonor = await seedOrg({ email: "expd@test.pk", type: "FOOD_DONOR", lat: 31.5106, lng: 74.3443 });

    const nearId = await publishListing(nearDonor, "Near Biryani", { totalQuantity: 50, deadlineHours: 4 });
    await publishListing(farDonor, "Far City Biryani");
    const suspListingId = await publishListing(suspendedDonor, "Suspended Donor Food");
    const expListingId = await publishListing(expiredDonor, "Expired Verification Donor Food");

    // Now suspend / expire those donors (T-27)
    await pool.query(`UPDATE organizations SET verification_status = 'SUSPENDED' WHERE id = $1`, [suspendedDonor.orgId]);
    await pool.query(`UPDATE organizations SET verification_expires_at = NOW() - interval '5 minutes' WHERE id = $1`, [expiredDonor.orgId]);

    // Unverified NGO gets 403 ORG_NOT_VERIFIED
    await request(app.getHttpServer())
      .get("/api/v1/donations/nearby?lat=31.51&lng=74.344&radiusMeters=10000")
      .set("Authorization", `Bearer ${unverifiedNgo.token}`)
      .expect(403);

    // Query with radius > 50000 or pageSize > 50 rejected by Zod (400)
    await request(app.getHttpServer())
      .get("/api/v1/donations/nearby?lat=31.51&lng=74.344&radiusMeters=60000")
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(400);
    await request(app.getHttpServer())
      .get("/api/v1/donations/nearby?lat=31.51&lng=74.344&pageSize=51")
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(400);

    // Valid discovery query returns ONLY nearId with fuzzed coordinates and no exactAddress
    const res = await request(app.getHttpServer())
      .get("/api/v1/donations/nearby?lat=31.51&lng=74.344&radiusMeters=10000")
      .set("Authorization", `Bearer ${ngo.token}`)
      .expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.items).toHaveLength(1);
    const item = res.body.items[0];
    expect(item.id).toBe(nearId);
    expect(item.id).not.toBe(suspListingId);
    expect(item.id).not.toBe(expListingId);
    expect(item.exactAddress).toBeUndefined();
    expect(item.pickupInstructions).toBeUndefined();
    expect(item.lat).toBeUndefined();
    expect(item.lng).toBeUndefined();

    const expectedFuzz = fuzzPublicCoordinate(31.5102, 74.3441);
    expect(item.publicLat).toBeCloseTo(expectedFuzz.lat, 4);
    expect(item.publicLng).toBeCloseTo(expectedFuzz.lng, 4);
    expect(JSON.stringify(res.body)).not.toContain("Plot 88 Private Back Alley");
  });

  it("T-22: distances computed strictly from public_location reveal only the snapped cell across multiple query origins", async () => {
    const ngo = await seedOrg({ email: "ngo-t22@test.pk", type: "RECIPIENT_NGO", lat: 31.51, lng: 74.34 });

    // Two distinct private addresses inside the SAME 0.004 deg snapped cell (~31.400, 73.100)
    const donorA = await seedOrg({ email: "cell-a@test.pk", type: "FOOD_DONOR", lat: 31.4001, lng: 73.1001 });
    const donorB = await seedOrg({ email: "cell-b@test.pk", type: "FOOD_DONOR", lat: 31.4014, lng: 73.1014 });
    expect(fuzzPublicCoordinate(31.4001, 73.1001)).toEqual(fuzzPublicCoordinate(31.4014, 73.1014));

    await publishListing(donorA, "Donor A Meals");
    await publishListing(donorB, "Donor B Meals");

    // Probe from three different origins (trilateration attempt)
    const probes = [
      [31.41, 73.11],
      [31.39, 73.12],
      [31.42, 73.08],
    ] as const;

    for (const [lat, lng] of probes) {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/donations/nearby?lat=${lat}&lng=${lng}&radiusMeters=10000`)
        .set("Authorization", `Bearer ${ngo.token}`)
        .expect(200);
      expect(res.body.items).toHaveLength(2);
      // Both donors MUST report identical distanceMeters from every probe point (zero private-coordinate leakage)
      expect(res.body.items[0].distanceMeters).toBe(res.body.items[1].distanceMeters);
      expect(res.body.items[0].publicLat).toBe(res.body.items[1].publicLat);
      expect(res.body.items[0].publicLng).toBe(res.body.items[1].publicLng);
    }
  });
});
