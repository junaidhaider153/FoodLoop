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

const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "utf8");

describe("Ticket T3.1 — Admin Verification Queue, Audited Doc URLs & Suspension Cascade (T-11, T-26)", () => {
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
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ACCESS_KEY = "foodloop_s3";
    process.env.S3_SECRET_KEY = "foodloop_s3_dev_secret";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_BUCKET_PRIVATE_DOCS = "foodloop-private-docs";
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

  async function registerUser(email: string, fullName: string, promoteToAdmin = false) {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword123!", fullName })
      .expect(201);
    const userId = res.body.user.id as string;

    if (promoteToAdmin) {
      await pool.query(`UPDATE user_profiles SET system_role = 'ADMIN' WHERE id = $1`, [userId]);
    }
    return { token: res.body.accessToken as string, userId };
  }

  async function onboardAndSubmitOrg(
    token: string,
    type: "FOOD_DONOR" | "RECIPIENT_NGO",
    name: string
  ) {
    const org = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        type,
        legalName: `${name} Legal`,
        displayName: name,
        pfaLicenseNumber: `PFA-${name.slice(0, 6)}`,
        ...(type === "RECIPIENT_NGO" ? { pccRegistrationNumber: `PCC-${name.slice(0, 6)}` } : {}),
        contactPhone: "+923001234567",
        contactEmail: `${name.toLowerCase().replace(/\s+/g, "")}@test.pk`,
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 10 Main Blvd Gulberg III",
          lat: 31.5102,
          lng: 74.3441,
        },
      })
      .expect(201);

    const orgId = org.body.id as string;
    const pfaDoc = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/documents`)
      .set("Authorization", `Bearer ${token}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", SAMPLE_PDF, "pfa.pdf")
      .expect(201);

    if (type === "RECIPIENT_NGO") {
      await request(app.getHttpServer())
        .post(`/api/v1/organizations/${orgId}/verification/documents`)
        .set("Authorization", `Bearer ${token}`)
        .field("docType", "PCC_CERTIFICATE")
        .attach("file", SAMPLE_PDF, "pcc.pdf")
        .expect(201);
    }

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/submit`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    return { orgId, docId: pfaDoc.body.id as string, locationId: org.body.primaryLocation.id as string };
  }

  it("T-11 & Punjab approval checklist: blocks non-admins, audits document views, enforces NACTA/PCC/doc review on approval", async () => {
    const admin = await registerUser("admin@foodloop.pk", "Platform Admin", true);
    const ngoUser = await registerUser("ngo@aid.pk", "NGO Lead");
    const otherUser = await registerUser("other@user.pk", "Outsider");

    const { orgId, docId } = await onboardAndSubmitOrg(ngoUser.token, "RECIPIENT_NGO", "Punjab Aid");

    // T-11: Unrelated non-admin user requesting private document signed URL gets 403 FORBIDDEN
    await request(app.getHttpServer())
      .get(`/api/v1/admin/documents/${docId}/signed-url`)
      .set("Authorization", `Bearer ${otherUser.token}`)
      .expect(403);

    // Queue returns the UNDER_REVIEW organization
    const queueRes = await request(app.getHttpServer())
      .get("/api/v1/admin/organizations")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(queueRes.body.total).toBe(1);
    expect(queueRes.body.items[0].id).toBe(orgId);
    expect(queueRes.body.verifiedBadgeDisclaimer).toContain("administrative registration records only");

    // Admin fetches audited signed URL -> downloads exact bytes + writes audit_logs row
    const urlRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/documents/${docId}/signed-url`)
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    const fileRes = await fetch(urlRes.body.url as string);
    expect(fileRes.status).toBe(200);
    expect(Buffer.from(await fileRes.arrayBuffer()).equals(SAMPLE_PDF)).toBe(true);

    // Approval without NACTA check -> 400 VALIDATION_ERROR
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/organizations/${orgId}/verification`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "APPROVED",
        reason: "Missing NACTA check",
        nactaProscribedListChecked: false,
        pccQrOrPortalChecked: true,
        documentAuthenticityReviewed: true,
      })
      .expect(400);

    // Approval of NGO without PCC check -> 422 VALIDATION_ERROR
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/organizations/${orgId}/verification`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "APPROVED",
        reason: "Missing PCC portal check",
        nactaProscribedListChecked: true,
        pccQrOrPortalChecked: false,
        documentAuthenticityReviewed: true,
      })
      .expect(422);

    // Approval without documentAuthenticityReviewed -> 422 VALIDATION_ERROR
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/organizations/${orgId}/verification`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "APPROVED",
        reason: "Forgot to confirm docs reviewed",
        nactaProscribedListChecked: true,
        pccQrOrPortalChecked: true,
      })
      .expect(422);

    // Complete approval succeeds and logs audit + outbox email
    const approveRes = await request(app.getHttpServer())
      .patch(`/api/v1/admin/organizations/${orgId}/verification`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "APPROVED",
        reason: "Verified PFA, PCC QR code, and NACTA proscribed list cleanly.",
        nactaProscribedListChecked: true,
        pccQrOrPortalChecked: true,
        documentAuthenticityReviewed: true,
      })
      .expect(200);
    expect(approveRes.body.verificationStatus).toBe("APPROVED");

    // Audit log endpoint confirms both document view and approval decision were audited
    const auditRes = await request(app.getHttpServer())
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    const actions = (auditRes.body.items as Array<{ action: string }>).map((i) => i.action);
    expect(actions).toContain("VERIFICATION_DOCUMENT_VIEWED");
    expect(actions).toContain("ORGANIZATION_VERIFICATION_APPROVED");
  });

  it("T-26: suspending a donor withdraws published listings, cancels unhanded-over reservations once, and preserves handed-over reservations", async () => {
    const admin = await registerUser("admin2@foodloop.pk", "Admin Two", true);
    const donorUser = await registerUser("donor@kitchen.pk", "Donor Kitchen");
    const ngo1User = await registerUser("ngo1@relief.pk", "NGO One");
    const ngo2User = await registerUser("ngo2@relief.pk", "NGO Two");

    const donor = await onboardAndSubmitOrg(donorUser.token, "FOOD_DONOR", "Lahore Kitchen");
    const ngo1 = await onboardAndSubmitOrg(ngo1User.token, "RECIPIENT_NGO", "Relief One");
    const ngo2 = await onboardAndSubmitOrg(ngo2User.token, "RECIPIENT_NGO", "Relief Two");

    // Approve all three organizations
    for (const [id, isNgo] of [
      [donor.orgId, false],
      [ngo1.orgId, true],
      [ngo2.orgId, true],
    ] as const) {
      await request(app.getHttpServer())
        .patch(`/api/v1/admin/organizations/${id}/verification`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({
          decision: "APPROVED",
          reason: "All statutory checks passed.",
          nactaProscribedListChecked: true,
          pccQrOrPortalChecked: isNgo,
          documentAuthenticityReviewed: true,
        })
        .expect(200);
    }

    // Create a published 100-portion listing for the donor
    const now = Date.now();
    const donRes = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id,
         title, total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES ($1, $2, $3, 'COOKED_MEALS', 'Biryani Trays', 100, 'portion', 'HOT_HELD_ABOVE_60C',
               'Sealed trays', $4, $5, $6, NOW(), 'PUBLISHED', NOW())
       RETURNING id`,
      [
        donor.orgId,
        donor.locationId,
        donorUser.userId,
        new Date(now - 3_600_000),
        new Date(now + 6 * 3_600_000),
        new Date(now + 3 * 3_600_000),
      ]
    );
    const donationId = donRes.rows[0]!.id;

    // NGO 1 reserves 30 (unhanded-over REQUESTED)
    const r1 = await reservationEngine.create({
      donationId,
      recipientOrganizationId: ngo1.orgId,
      actorId: ngo1User.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 30,
    });

    // NGO 2 reserves 40, donor accepts and confirms physical handover
    const r2 = await reservationEngine.create({
      donationId,
      recipientOrganizationId: ngo2.orgId,
      actorId: ngo2User.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 40,
    });
    await reservationEngine.accept({
      donationId,
      reservationId: r2.reservation.id,
      donorOrganizationId: donor.orgId,
      actorId: donorUser.userId,
    });
    await pool.query(
      `UPDATE reservations SET donor_confirmed_handover_at = NOW(), donor_reported_quantity = 40 WHERE id = $1`,
      [r2.reservation.id]
    );

    // Suspend the donor (TDD §9 cascade)
    const susp = await request(app.getHttpServer())
      .patch(`/api/v1/admin/organizations/${donor.orgId}/verification`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        decision: "SUSPENDED",
        reason: "PFA inspection suspension notice received.",
        nactaProscribedListChecked: true,
      })
      .expect(200);

    expect(susp.body.verificationStatus).toBe("SUSPENDED");
    expect(susp.body.withdrawnListings).toBe(1);
    expect(susp.body.cancelledReservations).toBe(1);
    expect(susp.body.preservedHandedOverReservations).toBe(1);

    // Verify DB invariants: listing WITHDRAWN, committed_quantity = 40 (only handed-over r2 kept!), r1 CANCELLED & released, r2 ACCEPTED
    const dCheck = await pool.query<{ status: string; committed_quantity: string }>(
      `SELECT status, committed_quantity FROM donations WHERE id = $1`,
      [donationId]
    );
    expect(dCheck.rows[0]!.status).toBe("WITHDRAWN");
    expect(Number(dCheck.rows[0]!.committed_quantity)).toBe(40);

    const r1Check = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [r1.reservation.id]
    );
    expect(r1Check.rows[0]!.status).toBe("CANCELLED");
    expect(r1Check.rows[0]!.allocation_released).toBe(true);

    const r2Check = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [r2.reservation.id]
    );
    expect(r2Check.rows[0]!.status).toBe("ACCEPTED");
    expect(r2Check.rows[0]!.allocation_released).toBe(false);
  });
});
