import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type pg from "pg";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { assertProductionSecretsValid } from "../../apps/api/src/common/config.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { REFRESH_COOKIE_NAME } from "../../apps/api/src/modules/auth/auth.controller.js";
import { RateLimiterService } from "../../apps/api/src/modules/auth/rate-limit.guard.js";
import { LocalSmtpTestServer } from "../helpers/local-smtp-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  getTestDatabaseUrl,
  resetTestDatabase,
} from "../helpers/test-db.js";

const execFileAsync = promisify(execFile);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function extractCookie(setCookieHeader: string | string[] | undefined, name: string): string | null {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const item of list) {
    const match = item.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) return match[1];
  }
  return null;
}

describe("Ticket T1.1 — local_jwt AuthProvider, Guards, Rate Limits, SMTP & admin:create", () => {
  let pool: pg.Pool;
  let smtpServer: LocalSmtpTestServer;
  let app: INestApplication;
  let rateLimiter: RateLimiterService;

  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

    smtpServer = new LocalSmtpTestServer();
    const smtpPort = await smtpServer.start();

    process.env.DATABASE_URL = getTestDatabaseUrl();
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(smtpPort);
    process.env.SMTP_USER = "";
    process.env.SMTP_PASS = "";
    process.env.EMAIL_FROM = "noreply@foodloop.local";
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
    await app.close(); // DatabaseModule.onModuleDestroy closes pool cleanly
    await smtpServer.stop();
    process.env = originalEnv;
  });

  it("registers a user with Argon2id hash, sends single-use SMTP verification email, and verifies once", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "Ayesha.Donor@Example.PK",
        password: "StrongPassword123!",
        fullName: "Ayesha Siddiqui",
        phone: "+923001234567",
      })
      .expect(201);

    expect(res.body.accessToken).toBeTypeOf("string");
    expect(res.body.user.email).toBe("ayesha.donor@example.pk");
    expect(res.body.user.systemRole).toBe("USER");
    expect(res.body.user.emailVerifiedAt).toBeNull();
    expect(res.body.user.passwordHash).toBeUndefined();

    // Refresh cookie set as httpOnly + SameSite=Lax
    const setCookies = res.headers["set-cookie"] as unknown as string[];
    const refreshCookieRaw = setCookies.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
    expect(refreshCookieRaw).toContain("HttpOnly");
    expect(refreshCookieRaw).toContain("SameSite=Lax");

    // Password stored strictly as PHC Argon2id hash
    const dbUser = await pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM user_profiles WHERE email = 'ayesha.donor@example.pk'`
    );
    expect(dbUser.rows[0]!.password_hash).toMatch(/^\$argon2id\$v=19\$/);

    // Verification mail received over real SMTP (not stored in notification_outbox)
    expect(smtpServer.messages).toHaveLength(1);
    const mail = smtpServer.messages[0]!;
    expect(mail.decoded).toContain("Verify your FoodLoop email address");
    const tokenMatch = mail.decoded.match(/Verification token:\s*([A-Za-z0-9_-]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const verifyToken = tokenMatch![1]!;

    const outboxCount = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM notification_outbox`
    );
    expect(outboxCount.rows[0]!.c).toBe(0);

    // First verification succeeds
    await request(app.getHttpServer())
      .post("/api/v1/auth/email/verify")
      .send({ token: verifyToken })
      .expect(200);

    const meRes = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(meRes.body.emailVerifiedAt).not.toBeNull();

    // Second verification with the same single-use token MUST fail
    await request(app.getHttpServer())
      .post("/api/v1/auth/email/verify")
      .send({ token: verifyToken })
      .expect(400);
  });

  it("T-12 BOPLA: blocks privileged fields on register and PATCH /users/me", async () => {
    const regBad = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "bopla@example.pk",
        password: "StrongPassword123!",
        fullName: "Attempt Admin",
        systemRole: "ADMIN",
      })
      .expect(400);
    expect(regBad.body.error.code).toBe("VALIDATION_ERROR");

    const regOk = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "normal@example.pk",
        password: "StrongPassword123!",
        fullName: "Normal User",
      })
      .expect(201);

    const patchBad = await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${regOk.body.accessToken}`)
      .send({ fullName: "Changed", systemRole: "ADMIN" })
      .expect(400);
    expect(patchBad.body.error.code).toBe("VALIDATION_ERROR");

    const patchOk = await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${regOk.body.accessToken}`)
      .send({ fullName: "Updated User", preferredLocale: "ur" })
      .expect(200);
    expect(patchOk.body.fullName).toBe("Updated User");
    expect(patchOk.body.preferredLocale).toBe("ur");
    expect(patchOk.body.systemRole).toBe("USER");
  });

  it("immediately returns 403 FORBIDDEN for suspended users on protected routes, login, and refresh", async () => {
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "suspended@example.pk",
        password: "StrongPassword123!",
        fullName: "Soon Suspended",
      })
      .expect(201);

    const cookie = extractCookie(reg.headers["set-cookie"], REFRESH_COOKIE_NAME)!;

    // Suspend user in DB while their JWT is still unexpired
    await pool.query(
      `UPDATE user_profiles SET account_status = 'SUSPENDED' WHERE email = 'suspended@example.pk'`
    );

    const meRes = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${reg.body.accessToken}`)
      .expect(403);
    expect(meRes.body.error.code).toBe("FORBIDDEN");

    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "suspended@example.pk", password: "StrongPassword123!" })
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${cookie}`)
      .expect(403);
  });

  it("T-36: enforces Origin check, rotates refresh tokens, revokes ALL sessions on rotated-token reuse & password reset", async () => {
    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "sessions@example.pk",
        password: "InitialPassword123!",
        fullName: "Session Tester",
      })
      .expect(201);
    const tokenR1 = extractCookie(reg.headers["set-cookie"], REFRESH_COOKIE_NAME)!;

    // Untrusted Origin blocked on refresh & logout
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "https://evil.example")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${tokenR1}`)
      .expect(403);

    // Rotate R1 -> R2 with trusted Origin
    const rot = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${tokenR1}`)
      .expect(200);
    const tokenR2 = extractCookie(rot.headers["set-cookie"], REFRESH_COOKIE_NAME)!;
    expect(tokenR2).not.toBe(tokenR1);

    // Reusing rotated R1 -> 401 AND revokes R2 immediately (T-36)
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${tokenR1}`)
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${tokenR2}`)
      .expect(401);

    // Login twice to create two fresh sessions, then reset password
    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "sessions@example.pk", password: "InitialPassword123!" })
      .expect(200);
    const sessionA = extractCookie(loginA.headers["set-cookie"], REFRESH_COOKIE_NAME)!;

    smtpServer.clear();
    await request(app.getHttpServer())
      .post("/api/v1/auth/password/forgot")
      .send({ email: "sessions@example.pk" })
      .expect(200);

    expect(smtpServer.messages).toHaveLength(1);
    const resetMatch = smtpServer.messages[0]!.decoded.match(/Reset token:\s*([A-Za-z0-9_-]+)/);
    expect(resetMatch?.[1]).toBeTruthy();
    const resetToken = resetMatch![1]!;

    await request(app.getHttpServer())
      .post("/api/v1/auth/password/reset")
      .send({ token: resetToken, newPassword: "BrandNewPassword456!" })
      .expect(200);

    // Single-use reset token cannot be replayed
    await request(app.getHttpServer())
      .post("/api/v1/auth/password/reset")
      .send({ token: resetToken, newPassword: "AnotherPassword789!" })
      .expect(400);

    // Prior refresh session is revoked after password reset (T-36)
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${sessionA}`)
      .expect(401);

    // Old password fails; new password logs in; logout revokes session
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "sessions@example.pk", password: "InitialPassword123!" })
      .expect(401);

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "sessions@example.pk", password: "BrandNewPassword456!" })
      .expect(200);
    const sessionB = extractCookie(loginB.headers["set-cookie"], REFRESH_COOKIE_NAME)!;

    await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${sessionB}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://localhost:3000")
      .set("Cookie", `${REFRESH_COOKIE_NAME}=${sessionB}`)
      .expect(401);
  });

  it("enforces TRD NFR-02 rate limits on login (5/min), forgot-password (3/hr), and register (5/hr)", async () => {
    // 5 failed logins allowed, 6th returns 429 RATE_LIMITED with Retry-After
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ email: "ratelimit@example.pk", password: "WrongPassword1!" })
        .expect(401);
    }
    const login6 = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "ratelimit@example.pk", password: "WrongPassword1!" })
      .expect(429);
    expect(login6.body.error.code).toBe("RATE_LIMITED");
    expect(Number(login6.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // 3 forgot-password allowed per account, 4th returns 429
    for (let i = 0; i < 3; i++) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/password/forgot")
        .send({ email: "forgotlimit@example.pk" })
        .expect(200);
    }
    await request(app.getHttpServer())
      .post("/api/v1/auth/password/forgot")
      .send({ email: "forgotlimit@example.pk" })
      .expect(429);

    // 5 registrations per IP allowed, 6th returns 429
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/register")
        .send({
          email: `reg${i}@example.pk`,
          password: "StrongPassword123!",
          fullName: `Reg User ${i}`,
        })
        .expect(201);
    }
    await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "reg6@example.pk",
        password: "StrongPassword123!",
        fullName: "Reg User 6",
      })
      .expect(429);
  });

  it("creates the first ADMIN on an empty database via scripts/admin-create.mjs and validates production secret hygiene", async () => {
    // Verify empty user_profiles table
    const countBefore = await pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM user_profiles`);
    expect(countBefore.rows[0]!.c).toBe(0);

    const scriptPath = path.join(ROOT_DIR, "scripts/admin-create.mjs");
    const { stdout } = await execFileAsync(
      process.execPath,
      [scriptPath, "--email", "admin@foodloop.pk", "--name", "Punjab Pilot Admin"],
      {
        env: {
          ...process.env,
          DATABASE_URL: getTestDatabaseUrl(),
          ADMIN_PASSWORD: "AdminBootstrapPassword99!",
        },
      }
    );
    expect(stdout).toContain("ADMIN_CREATED_CLI");

    // Admin created via CLI can immediately log in and access GET /users/me with role ADMIN
    const loginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "admin@foodloop.pk", password: "AdminBootstrapPassword99!" })
      .expect(200);
    expect(loginRes.body.user.systemRole).toBe("ADMIN");
    expect(loginRes.body.user.emailVerifiedAt).not.toBeNull();

    // Production startup guard rejects placeholder secrets
    expect(() =>
      assertProductionSecretsValid({
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: "replace-with-64-char-hex-secret",
        JWT_REFRESH_SECRET: "a".repeat(64),
        COLLECTION_TOKEN_HMAC_SECRET: "b".repeat(64),
      })
    ).toThrow(/replace-with/);
  });
});
