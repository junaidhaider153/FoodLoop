import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
import { LocalS3TestServer } from "../helpers/local-s3-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  getTestDatabaseUrl,
  resetTestDatabase,
} from "../helpers/test-db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AGENT_YAML_PATH = path.resolve(__dirname, "../../configs/agent.yaml");

function extractRefreshCookie(setCookieHeader: string[] | string | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const raw = list.find((c) => c.startsWith("foodloop_refresh="));
  if (!raw) throw new Error("Missing foodloop_refresh cookie");
  return raw.split(";")[0]!;
}

describe("Ticket T3.5 — OWASP Top 10 & Security Regression Matrix (T-11, T-12, T-18, T-36, ADR-010, ADR-012)", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let s3Server: LocalS3TestServer;
  let rateLimiter: RateLimiterService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

    s3Server = new LocalS3TestServer();
    const s3Endpoint = await s3Server.start();

    process.env.DATABASE_URL = getTestDatabaseUrl();
    process.env.S3_ENDPOINT = s3Endpoint;
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ACCESS_KEY = "foodloop_s3";
    process.env.S3_SECRET_KEY = "foodloop_s3_dev_secret";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_BUCKET_PRIVATE_DOCS = "foodloop-private-docs";
    process.env.WEB_ORIGIN = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "sec-test-access-secret-0123456789abcdef0123456789abcdef";
    process.env.JWT_REFRESH_SECRET = "sec-test-refresh-secret-0123456789abcdef0123456789abcdef";
    process.env.COLLECTION_TOKEN_HMAC_SECRET =
      "sec-test-hmac-secret-0123456789abcdef0123456789abcdef";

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
    await s3Server.stop();
    process.env = originalEnv;
  });

  async function registerUser(email: string, role?: "ADMIN") {
    rateLimiter.reset();
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "StrongPassword#123", fullName: "Security User" });
    expect(res.status).toBe(201);
    const userId = res.body.user.id as string;
    if (role) {
      await pool.query(`UPDATE user_profiles SET system_role = $2 WHERE id = $1`, [userId, role]);
    }
    return {
      userId,
      token: res.body.accessToken as string,
      refreshCookie: extractRefreshCookie(res.headers["set-cookie"]),
    };
  }

  it("T-12 (BOPLA): rejects privileged client fields on register, profile update, org onboarding, and donation creation", async () => {
    // 1. Register attempting privilege escalation
    const badReg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "attacker@sec.test",
        password: "StrongPassword#123",
        fullName: "Attacker",
        systemRole: "SUPER_ADMIN",
      });
    expect(badReg.status).toBe(400);
    expect(badReg.body.error.code).toBe("VALIDATION_ERROR");

    const user = await registerUser("normal@sec.test");

    // 2. Profile PATCH attempting systemRole / accountStatus override
    const badPatchMe = await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ fullName: "Normal", systemRole: "ADMIN" });
    expect(badPatchMe.status).toBe(400);
    expect(badPatchMe.body.error.code).toBe("VALIDATION_ERROR");

    // 3. Organization create attempting verificationStatus=APPROVED injection
    const badOrg = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Sneaky Kitchen",
        displayName: "Sneaky Kitchen",
        pfaLicenseNumber: "PFA-123",
        contactPhone: "+923001112233",
        contactEmail: "sneaky@sec.test",
        verificationStatus: "APPROVED",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg",
          exactAddress: "Plot 123, Main Blvd",
          lat: 31.51,
          lng: 74.34,
        },
      });
    expect(badOrg.status).toBe(400);
    expect(badOrg.body.error.code).toBe("VALIDATION_ERROR");

    // Valid org creation succeeds with PENDING_SUBMISSION, then PATCH attempting verificationStatus fails
    const okOrg = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Legit Kitchen",
        displayName: "Legit Kitchen",
        pfaLicenseNumber: "PFA-123",
        contactPhone: "+923001112233",
        contactEmail: "legit@sec.test",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "Gulberg",
          exactAddress: "Plot 123, Main Blvd",
          lat: 31.51,
          lng: 74.34,
        },
      });
    expect(okOrg.status).toBe(201);
    expect(okOrg.body.verificationStatus).toBe("PENDING_SUBMISSION");

    const badOrgPatch = await request(app.getHttpServer())
      .patch(`/api/v1/organizations/${okOrg.body.id}`)
      .set("Authorization", `Bearer ${user.token}`)
      .send({ verificationStatus: "APPROVED", displayName: "Updated" });
    expect(badOrgPatch.status).toBe(400);
    expect(badOrgPatch.body.error.code).toBe("VALIDATION_ERROR");

    // 4. Approve donor, then submit donation with client-injected status=PUBLISHED & committedQuantity=99 -> ignored/stripped
    await pool.query(
      `UPDATE organizations SET verification_status = 'APPROVED', verified_at = NOW(), verification_expires_at = NOW() + interval '90 days' WHERE id = $1`,
      [okOrg.body.id]
    );
    const now = Date.now();
    const donAttempt = await request(app.getHttpServer())
      .post("/api/v1/donations")
      .set("Authorization", `Bearer ${user.token}`)
      .send({
        pickupLocationId: okOrg.body.primaryLocation.id,
        categoryId: "COOKED_MEALS",
        title: "BOPLA Test Meals",
        totalQuantity: 50,
        quantityUnit: "portion",
        storageCondition: "HOT_HELD_ABOVE_60C",
        packagingCondition: "Trays",
        preparedAt: new Date(now - 30 * 60_000).toISOString(),
        collectionDeadline: new Date(now + 2 * 3_600_000).toISOString(),
        foodExpiryAt: new Date(now + 5 * 3_600_000).toISOString(),
        donorSafetyAttested: true,
        status: "PUBLISHED",
        committedQuantity: 40,
      });
    expect(donAttempt.status).toBe(201);
    expect(donAttempt.body.status).toBe("DRAFT");
    expect(donAttempt.body.committedQuantity).toBe("0.000");
  });

  it("T-36 & JWT/CSRF hardening: blocks alg:none/tampered JWTs, untrusted Origin on refresh/logout, and revokes all sessions on refresh reuse", async () => {
    const user = await registerUser("jwt@sec.test");

    // 1. Unsigned alg:none JWT -> 401
    const noneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const fakePayload = Buffer.from(
      JSON.stringify({ sub: user.userId, exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString("base64url");
    const algNoneRes = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${noneHeader}.${fakePayload}.`);
    expect(algNoneRes.status).toBe(401);

    // 2. Tampered signature -> 401
    const parts = user.token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.tampered_signature_0000`;
    const tamperedRes = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${tampered}`);
    expect(tamperedRes.status).toBe(401);

    // 3. Cross-origin CSRF attempt on /auth/refresh and /auth/logout -> 403
    const csrfRefresh = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "https://evil.attacker.example")
      .set("Cookie", user.refreshCookie);
    expect(csrfRefresh.status).toBe(403);

    const csrfLogout = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Origin", "https://evil.attacker.example")
      .set("Cookie", user.refreshCookie);
    expect(csrfLogout.status).toBe(403);

    // 4. T-36: Legitimate rotation succeeds, then replaying old refresh token revokes ALL user sessions!
    const rotated = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", user.refreshCookie);
    expect(rotated.status).toBe(200);
    const newCookie = extractRefreshCookie(rotated.headers["set-cookie"]);

    // Attacker replays old (already rotated) refresh token -> 401 + family revocation
    const replayOld = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", user.refreshCookie);
    expect(replayOld.status).toBe(401);

    // Even the newer rotated token is now revoked!
    const afterRevoke = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", newCookie);
    expect(afterRevoke.status).toBe(401);
  });

  it("T-11, upload validation, cross-org BOLA, SQLi hardening, T-18 append-only triggers, PII-free QR & ADR-012 AI gate", async () => {
    const donor = await registerUser("donor@bola.test");
    const ngoA = await registerUser("ngoa@bola.test");
    const ngoB = await registerUser("ngob@bola.test");

    // Create donor org
    const donorOrgRes = await request(app.getHttpServer())
      .post("/api/v1/organizations")
      .set("Authorization", `Bearer ${donor.token}`)
      .send({
        type: "FOOD_DONOR",
        legalName: "Donor Secret Kitchen",
        displayName: "Donor Secret Kitchen",
        pfaLicenseNumber: "PFA-SECRET-99",
        contactPhone: "+923009998877",
        contactEmail: "secret@bola.test",
        primaryLocation: {
          city: "Lahore",
          areaPublicLabel: "DHA Phase 5",
          exactAddress: "House 77-Z Secret Back Entrance",
          lat: 31.469,
          lng: 74.409,
        },
      });
    expect(donorOrgRes.status).toBe(201);
    const donorOrgId = donorOrgRes.body.id as string;

    // Upload validation: spoofed HTML disguised as PDF -> 422; >5MB file -> 413/422
    const spoofed = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${donorOrgId}/verification/documents`)
      .set("Authorization", `Bearer ${donor.token}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", Buffer.from("<html><script>alert(1)</script></html>"), {
        filename: "pfa.pdf",
        contentType: "application/pdf",
      });
    expect([400, 422]).toContain(spoofed.status);
    expect(spoofed.body.error.code).toBe("VALIDATION_ERROR");

    const oversizedPdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n"),
      Buffer.alloc(5 * 1024 * 1024 + 1024, 0x41),
    ]);
    const bigRes = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${donorOrgId}/verification/documents`)
      .set("Authorization", `Bearer ${donor.token}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", oversizedPdf, {
        filename: "huge.pdf",
        contentType: "application/pdf",
      });
    expect([400, 413, 422]).toContain(bigRes.status);

    // Legitimate PDF upload succeeds
    const validDoc = await request(app.getHttpServer())
      .post(`/api/v1/organizations/${donorOrgId}/verification/documents`)
      .set("Authorization", `Bearer ${donor.token}`)
      .field("docType", "PFA_LICENSE")
      .attach("file", Buffer.from("%PDF-1.4\n%valid-pfa-doc\n%%EOF"), {
        filename: "pfa.pdf",
        contentType: "application/pdf",
      });
    expect(validDoc.status).toBe(201);

    // T-11: Outsider requesting private document signed URL -> 403
    const outsiderDocUrl = await request(app.getHttpServer())
      .get(`/api/v1/admin/documents/${validDoc.body.id}/signed-url`)
      .set("Authorization", `Bearer ${ngoB.token}`);
    expect(outsiderDocUrl.status).toBe(403);

    // Outsider GET /organizations/:id must redact private fields
    const outsiderOrg = await request(app.getHttpServer())
      .get(`/api/v1/organizations/${donorOrgId}`)
      .set("Authorization", `Bearer ${ngoB.token}`);
    expect(outsiderOrg.status).toBe(200);
    expect(outsiderOrg.body.primaryLocation.exactAddress).toBeUndefined();
    expect(outsiderOrg.body.documents).toBeUndefined();
    expect(outsiderOrg.body.pfaLicenseNumber).toBeUndefined();

    // Non-admin blocked from admin endpoints
    for (const ep of ["/api/v1/admin/organizations", "/api/v1/admin/disputes", "/api/v1/admin/audit-logs"]) {
      const r = await request(app.getHttpServer())
        .get(ep)
        .set("Authorization", `Bearer ${ngoA.token}`);
      expect(r.status).toBe(403);
    }

    // Approve donor & NGO A, create published listing, reserve, accept, issue pickup pass -> verify zero PII in QR & DB hashes
    const ngoAOrg = await pool.query<{ id: string }>(
      `INSERT INTO organizations (type, legal_name, display_name, pfa_license_number, pcc_registration_number, contact_phone, contact_email, verification_status, verified_at, verification_expires_at)
       VALUES ('RECIPIENT_NGO', 'NGO A Legal', 'NGO A', 'PFA-A', 'PCC-A', '+923005556677', 'ngoa@bola.test', 'APPROVED', NOW(), NOW() + interval '90 days')
       RETURNING id`
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status) VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [ngoAOrg.rows[0]!.id, ngoA.userId]
    );
    await pool.query(
      `UPDATE organizations SET verification_status = 'APPROVED', verified_at = NOW(), verification_expires_at = NOW() + interval '90 days' WHERE id = $1`,
      [donorOrgId]
    );

    const don = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id, title,
         total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Security Check Meals', 30, 'portion',
         'HOT_HELD_ABOVE_60C', 'Trays', NOW() - interval '20 minutes',
         NOW() + interval '5 hours', NOW() + interval '2 hours', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donorOrgId, donorOrgRes.body.primaryLocation.id, donor.userId]
    );

    const resCreate = await request(app.getHttpServer())
      .post(`/api/v1/donations/${don.rows[0]!.id}/reservations`)
      .set("Authorization", `Bearer ${ngoA.token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ requestedQuantity: 10, collectorPhone: "+923009991122" });
    expect(resCreate.status).toBe(201);
    const reservationId = resCreate.body.id as string;

    const acceptRes = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/accept`)
      .set("Authorization", `Bearer ${donor.token}`);
    expect(acceptRes.status).toBe(200);

    // Outsider NGO B cannot read reservation or issue pass (403)
    const bolaResRead = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${reservationId}`)
      .set("Authorization", `Bearer ${ngoB.token}`);
    expect(bolaResRead.status).toBe(403);

    const bolaPass = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngoB.token}`);
    expect(bolaPass.status).toBe(403);

    // Legitimate pickup pass is opaque (zero PII) and raw token/PIN are NEVER stored in DB
    const passRes = await request(app.getHttpServer())
      .post(`/api/v1/reservations/${reservationId}/pickup-pass`)
      .set("Authorization", `Bearer ${ngoA.token}`);
    expect(passRes.status).toBe(201);
    const rawQr = passRes.body.qrToken as string;
    const rawPin = passRes.body.fallbackPin as string;
    expect(rawQr).toMatch(/^[A-Za-z0-9_-]{32,64}$/);
    expect(rawQr).not.toContain("92300");
    expect(rawQr).not.toContain("House 77-Z");

    const tokRow = await pool.query<{ qr_token_hash: string; fallback_pin_hash: string }>(
      `SELECT qr_token_hash, fallback_pin_hash FROM collection_tokens WHERE reservation_id = $1`,
      [reservationId]
    );
    expect(tokRow.rows[0]!.qr_token_hash).not.toBe(rawQr);
    expect(tokRow.rows[0]!.fallback_pin_hash).not.toBe(rawPin);
    expect(tokRow.rows[0]!.qr_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokRow.rows[0]!.fallback_pin_hash).toMatch(/^[0-9a-f]{64}$/);

    // SQLi input hardening -> rejected cleanly with 400/422, zero 500s
    const sqliNearby = await request(app.getHttpServer())
      .get("/api/v1/donations/nearby?lat=31.5&lng=74.3&categoryId=COOKED_MEALS' OR '1'='1")
      .set("Authorization", `Bearer ${ngoA.token}`);
    expect([400, 422]).toContain(sqliNearby.status);

    const sqliReport = await request(app.getHttpServer())
      .get("/api/v1/reports/donations?from=2026-01-01'; DROP TABLE donations;--&to=2026-12-31")
      .set("Authorization", `Bearer ${ngoA.token}`);
    expect([400, 422]).toContain(sqliReport.status);

    // T-18: PostgreSQL append-only trigger blocks UPDATE/DELETE on audit_logs & collection_events
    await expect(
      pool.query(`UPDATE audit_logs SET action = 'TAMPERED' WHERE entity_id = $1`, [reservationId])
    ).rejects.toThrow();
    await expect(
      pool.query(`DELETE FROM collection_events WHERE reservation_id = $1`, [reservationId])
    ).rejects.toThrow();

    // ADR-012: Phase 4 AI assistant remains strictly disabled in configs/agent.yaml
    const agentYaml = fs.readFileSync(AGENT_YAML_PATH, "utf8");
    expect(agentYaml).toMatch(/enabled:\s*false/);
    expect(process.env.AI_ASSISTANT_ENABLED).not.toBe("true");
  });
});
