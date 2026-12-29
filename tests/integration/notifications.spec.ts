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

describe("Ticket T2.5 — Notifications Inbox, Push Subscriptions & Atomic Nearby Listing Alerts", () => {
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

  async function seedApprovedOrg(email: string, type: "FOOD_DONOR" | "RECIPIENT_NGO", lat: number, lng: number) {
    rateLimiter.reset();
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword123!", fullName: email })
      .expect(201);
    const token = reg.body.accessToken as string;
    const userId = reg.body.user.id as string;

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
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 99 Private Street",
          lat,
          lng,
        },
      })
      .expect(201);

    await pool.query(
      `UPDATE organizations
       SET verification_status = 'APPROVED', verified_at = NOW(), verification_expires_at = NOW() + interval '90 days'
       WHERE id = $1`,
      [org.body.id]
    );

    return { token, userId, orgId: org.body.id as string, locationId: org.body.primaryLocation.id as string };
  }

  it("atomically alerts nearby approved NGOs (in-app + WEB_PUSH, no email), enforces inbox BOLA, and registers Web Push subscriptions", async () => {
    const donor = await seedApprovedOrg("donor-n@test.pk", "FOOD_DONOR", 31.5102, 74.3441);
    const nearNgo = await seedApprovedOrg("near-ngo@test.pk", "RECIPIENT_NGO", 31.515, 74.35);
    const farNgo = await seedApprovedOrg("far-ngo@test.pk", "RECIPIENT_NGO", 31.95, 74.85); // > 60km away

    // Register Web Push subscription for nearNgo
    const subRes = await request(app.getHttpServer())
      .post("/api/v1/push-subscriptions")
      .set("Authorization", `Bearer ${nearNgo.token}`)
      .send({
        endpoint: "https://push.example.test/sub/abc123",
        keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
        userAgent: "Chrome Android",
      })
      .expect(201);
    expect(subRes.body.endpoint).toBe("https://push.example.test/sub/abc123");

    // Publish listing -> atomically creates in-app + WEB_PUSH outbox alert for nearNgo ONLY (no EMAIL, no farNgo)
    const draft = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        pickupLocationId: donor.locationId,
        categoryId: "COOKED_MEALS",
        title: "Fresh Pulao Trays",
        totalQuantity: 60,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Sealed trays",
        preparedAt: atHours(-1),
        foodExpiryAt: atHours(7),
        collectionDeadline: atHours(3),
        donorSafetyAttested: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/donations/${draft.body.id}/publish`)
      .set("Authorization", `Bearer ${donor.token}`)
      .expect(200);

    // Near NGO sees 1 unread notification without exactAddress leakage
    const nearInbox = await request(app.getHttpServer())
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${nearNgo.token}`)
      .expect(200);
    expect(nearInbox.body.total).toBe(1);
    expect(nearInbox.body.unreadCount).toBe(1);
    expect(nearInbox.body.items[0].eventType).toBe("NEW_LISTING_NEARBY");
    expect(JSON.stringify(nearInbox.body)).not.toContain("Plot 99 Private Street");

    // Far NGO sees 0 notifications
    const farInbox = await request(app.getHttpServer())
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${farNgo.token}`)
      .expect(200);
    expect(farInbox.body.total).toBe(0);

    // Outbox contains 1 WEB_PUSH row and 0 EMAIL rows for new_listing_nearby (ADR-023)
    const outboxRows = await pool.query<{ channel: string; recipient_user_id: string }>(
      `SELECT channel, recipient_user_id FROM notification_outbox WHERE event_key LIKE 'new_listing_nearby:%'`
    );
    expect(outboxRows.rows).toEqual([{ channel: "WEB_PUSH", recipient_user_id: nearNgo.userId }]);

    const notifId = nearInbox.body.items[0].id as string;

    // BOLA: farNgo cannot mark nearNgo's notification as read -> 403 FORBIDDEN
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set("Authorization", `Bearer ${farNgo.token}`)
      .expect(403);

    // Owner marks read -> unreadCount becomes 0
    await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set("Authorization", `Bearer ${nearNgo.token}`)
      .expect(200);

    const afterRead = await request(app.getHttpServer())
      .get("/api/v1/notifications?unreadOnly=true")
      .set("Authorization", `Bearer ${nearNgo.token}`)
      .expect(200);
    expect(afterRead.body.unreadCount).toBe(0);
    expect(afterRead.body.items).toHaveLength(0);
  });
});
