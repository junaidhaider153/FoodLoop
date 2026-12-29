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

const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "utf8");
const SPOOFED_PDF = Buffer.from("<html><script>alert(1)</script></html>", "utf8");

describe("Ticket T1.3 — Organization Onboarding & Punjab PFA/PCC Verification Submission API", () => {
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

  async function registerUser(email: string, fullName: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword123!", fullName })
      .expect(201);
    return res.body.accessToken as string;
  }

  it("onboards a FOOD_DONOR with ~400m fuzzed public_location, blocks missing PFA/spoofed upload, and reaches UNDER_REVIEW", async () => {
    const donorToken = await registerUser("donor@bakers.pk", "Tariq Baker");

    // BOPLA blocked: verificationStatus cannot be sent by client
    await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Lahore Fresh Bakers Pvt Ltd",
        displayName: "Lahore Fresh Bakers",
        contactPhone: "+923001112233",
        contactEmail: "ops@bakers.pk",
        verificationStatus: "APPROVED",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 14 Main Blvd Gulberg III",
          lat: 31.5102,
          lng: 74.3441,
        },
      })
      .expect(400);

    // Create donor without PFA license initially
    const created = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Lahore Fresh Bakers Pvt Ltd",
        displayName: "Lahore Fresh Bakers",
        contactPhone: "+923001112233",
        contactEmail: "ops@bakers.pk",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg III",
          exactAddress: "Plot 14 Main Blvd Gulberg III",
          lat: 31.5102,
          lng: 74.3441,
        },
      })
      .expect(201);

    const orgId = created.body.id as string;
    expect(created.body.verificationStatus).toBe("PENDING_SUBMISSION");
    const expectedFuzz = fuzzPublicCoordinate(31.5102, 74.3441);
    expect(created.body.primaryLocation.publicLat).toBeCloseTo(expectedFuzz.lat, 4);
    expect(created.body.primaryLocation.publicLng).toBeCloseTo(expectedFuzz.lng, 4);

    // Pilot limit: second organization by same user is blocked (409)
    await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donorToken}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Second Bakery Ltd",
        displayName: "Second Bakery",
        contactPhone: "+923009998877",
        contactEmail: "ops2@bakers.pk",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "DHA Phase 5",
          exactAddress: "Street 4 Sector C DHA",
          lat: 31.4697,
          lng: 74.4105,
        },
      })
      .expect(409);

    // Submit without PFA number or PFA document -> 422
    const missingSubmit = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/submit`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(422);
    expect(missingSubmit.body.error.details.missing).toContain("pfaLicenseNumber");
    expect(missingSubmit.body.error.details.missing).toContain("document:PFA_LICENSE");

    // Spoofed MIME document upload rejected via magic-byte check
    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/documents`)
      .set("Authorization", `Bearer ${donorToken}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", SPOOFED_PDF, { filename: "fake.pdf", contentType: "application/pdf" })
      .expect(400);

    // Add PFA license number and upload valid PDF
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ pfaLicenseNumber: "PFA-LHR-2026-00412" })
      .expect(200);

    const docRes = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/documents`)
      .set("Authorization", `Bearer ${donorToken}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", SAMPLE_PDF, { filename: "pfa-license.pdf", contentType: "application/pdf" })
      .expect(201);
    expect(docRes.body.detectedMimeType).toBe("application/pdf");
    expect(docRes.body.sha256Checksum).toHaveLength(64);

    // Submit now reaches UNDER_REVIEW
    const submitted = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${orgId}/verification/submit`)
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);
    expect(submitted.body.verificationStatus).toBe("UNDER_REVIEW");

    // Identity fields cannot be altered while UNDER_REVIEW
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${orgId}`)
      .set("Authorization", `Bearer ${donorToken}`)
      .send({ pfaLicenseNumber: "TAMPERED-123" })
      .expect(409);

    // GET /organizations/me includes own exactAddress and documents
    const mine = await request(app.getHttpServer())
      .get("/api/v1/organizations/me")
      .set("Authorization", `Bearer ${donorToken}`)
      .expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].primaryLocation.exactAddress).toBe("Plot 14 Main Blvd Gulberg III");
    expect(mine.body[0].documents).toHaveLength(1);
  });

  it("enforces NGO PCC + PFA requirements, supports REJECTED -> resubmit, and redacts NGO shelter address from outsiders (BOLA)", async () => {
    const ngoToken = await registerUser("ngo@welfare.pk", "Sana Welfare");
    const outsiderToken = await registerUser("outsider@other.pk", "Other User");

    const ngo = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({
        type: "RECIPIENT_NGO",
        legalName: "Faisalabad Relief Foundation",
        displayName: "Faisalabad Relief",
        pfaLicenseNumber: "PFA-FSD-2026-099",
        contactPhone: "+923011234567",
        contactEmail: "relief@welfare.pk",
        primaryLocation: {
          city: "Faisalabad",
          areaPublicLabel: "Peoples Colony",
          exactAddress: "House 22B Street 9 Shelter",
          lat: 31.418,
          lng: 73.079,
        },
      })
      .expect(201);
    const ngoId = ngo.body.id as string;

    // Outsider GET redacts NGO shelter location and private fields completely
    const outsiderView = await request(app.getHttpServer())
      .get(`/api/v1/organizations/${ngoId}`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .expect(200);
    expect(outsiderView.body.primaryLocation).toBeNull();
    expect(outsiderView.body.contactPhone).toBeUndefined();
    expect(outsiderView.body.documents).toBeUndefined();

    // Outsider cannot PATCH or upload documents (BOLA 403)
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${ngoId}`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({ displayName: "Hijacked" })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/documents`)
      .set("Authorization", `Bearer ${outsiderToken}`)
      .field("docType", "PCC_CERTIFICATE")
      .attach("file", SAMPLE_PDF, "pcc.pdf")
      .expect(403);

    // Missing PCC number and documents -> 422
    const missRes = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/submit`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .expect(422);
    expect(missRes.body.error.details.missing).toContain("pccRegistrationNumber");
    expect(missRes.body.error.details.missing).toContain("document:PCC_CERTIFICATE");
    expect(missRes.body.error.details.missing).toContain("document:PFA_LICENSE");

    // Add PCC registration number + upload both required documents -> submit succeeds
    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${ngoId}`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({ pccRegistrationNumber: "PCC-PB-2026-7712" })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/documents`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", SAMPLE_PDF, "pfa.pdf")
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/documents`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .field("docType", "PCC_CERTIFICATE")
      .attach("file", SAMPLE_PDF, "pcc.pdf")
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/submit`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .expect(200);

    // Simulate admin rejection -> org can update & resubmit cleanly
    await pool.query(
      `UPDATE organizations SET verification_status = 'REJECTED' WHERE id = $1`,
      [ngoId]
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${ngoId}`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .send({ pccRegistrationNumber: "PCC-PB-2026-7712-REV2" })
      .expect(200);

    const resubmitted = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${ngoId}/verification/submit`)
      .set("Authorization", `Bearer ${ngoToken}`)
      .expect(200);
    expect(resubmitted.body.verificationStatus).toBe("UNDER_REVIEW");
  });
});
