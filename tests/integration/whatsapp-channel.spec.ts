import { createHmac } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../apps/api/src/app.module.js";
import { configureApiApp } from "../../apps/api/src/configure-app.js";
import { DATABASE_POOL } from "../../apps/api/src/database/database.module.js";
import { EMAIL_PROVIDER } from "../../apps/api/src/modules/email/email-provider.interface.js";
import { OutboxDispatcherService } from "../../apps/worker/src/outbox/outbox-dispatcher.service.js";
import { SmtpOutboxChannel } from "../../apps/worker/src/outbox/smtp-outbox.channel.js";
import { WebPushOutboxChannel } from "../../apps/worker/src/outbox/web-push-outbox.channel.js";
import { WhatsappWebhookChannel } from "../../apps/worker/src/outbox/whatsapp-webhook.channel.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

interface CapturedWebhookRequest {
  headers: http.IncomingHttpHeaders;
  body: string;
}

describe("Phase 4 T4.4 — Locale Persistence & Opt-In WhatsApp WEBHOOK NotificationChannel", () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let server: http.Server;
  let stubUrl: string;
  let nextStatusCode = 200;
  const received: CapturedWebhookRequest[] = [];

  let userToken: string;
  let userId: string;

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);
    await resetTestDatabase(pool);

    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        received.push({
          headers: req.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        });
        res.statusCode = nextStatusCode;
        res.end(nextStatusCode >= 200 && nextStatusCode < 300 ? "ok" : "upstream-error");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as AddressInfo;
    stubUrl = `http://127.0.0.1:${addr.port}/whatsapp`;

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

    const reg = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "urdu-user@foodloop.test",
        password: "Password123!",
        fullName: "Urdu Test User",
      })
      .expect(201);
    userId = reg.body.user.id;
    await pool.query(
      "UPDATE user_profiles SET email_verified_at = NOW() WHERE id = $1",
      [userId]
    );
    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: "urdu-user@foodloop.test", password: "Password123!" })
      .expect(200);
    userToken = login.body.accessToken;
  });

  afterAll(async () => {
    await app?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("persists preferredLocale ('en' | 'ur') via PATCH /api/v1/users/me and rejects invalid locales", async () => {
    const updUr = await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ preferredLocale: "ur" })
      .expect(200);
    expect(updUr.body.preferredLocale).toBe("ur");

    const me = await request(app.getHttpServer())
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${userToken}`)
      .expect(200);
    expect(me.body.preferredLocale).toBe("ur");

    await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ preferredLocale: "fr" })
      .expect(400);

    const updEn = await request(app.getHttpServer())
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ preferredLocale: "en" })
      .expect(200);
    expect(updEn.body.preferredLocale).toBe("en");
  });

  it("treats unconfigured WHATSAPP_WEBHOOK_URL as a safe no-op with zero outbound calls", async () => {
    received.length = 0;
    const webhookChannel = new WhatsappWebhookChannel(pool, {
      webhookUrl: "",
      accessToken: "",
      hmacSecret: "",
    });
    const dispatcher = new OutboxDispatcherService(
      pool,
      new SmtpOutboxChannel(pool),
      new WebPushOutboxChannel(pool),
      webhookChannel
    );

    const eventKey = "whatsapp_noop_test_1";
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ($1, 'WEBHOOK', $2, $3::jsonb)`,
      [
        eventKey,
        userId,
        JSON.stringify({ event: "RESERVATION_ACCEPTED", title: "Pickup approved" }),
      ]
    );

    const res = await dispatcher.dispatchBatch(10);
    expect(res.delivered).toBe(1);
    expect(received.length).toBe(0);

    const row = await pool.query<{ status: string }>(
      `SELECT status FROM notification_outbox WHERE event_key = $1`,
      [eventKey]
    );
    expect(row.rows[0]?.status).toBe("DELIVERED");
  });

  it("delivers signed HMAC-SHA256 WEBHOOK payloads to local stub and retries to DEAD_LETTER without leaking secrets", async () => {
    received.length = 0;
    nextStatusCode = 200;
    const secretToken = "super-secret-whatsapp-token-999";
    const hmacSecret = "super-secret-hmac-key-888";

    const webhookChannel = new WhatsappWebhookChannel(pool, {
      webhookUrl: stubUrl,
      accessToken: secretToken,
      hmacSecret,
    });
    const dispatcher = new OutboxDispatcherService(
      pool,
      new SmtpOutboxChannel(pool),
      new WebPushOutboxChannel(pool),
      webhookChannel
    );

    const okKey = "whatsapp_ok_test_1";
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ($1, 'WEBHOOK', $2, $3::jsonb)`,
      [
        okKey,
        userId,
        JSON.stringify({
          event: "RESERVATION_READY",
          title: "Food Ready for Pickup",
          message: "Show 6-digit PIN at donor desk.",
          locale: "ur",
        }),
      ]
    );

    const okRes = await dispatcher.dispatchBatch(10);
    expect(okRes.delivered).toBe(1);
    expect(received.length).toBe(1);

    const reqCaptured = received[0]!;
    expect(reqCaptured.headers.authorization).toBe(`Bearer ${secretToken}`);
    expect(reqCaptured.headers["x-foodloop-event-key"]).toBe(okKey);

    const expectedSig =
      "sha256=" + createHmac("sha256", hmacSecret).update(reqCaptured.body).digest("hex");
    expect(reqCaptured.headers["x-foodloop-signature"]).toBe(expectedSig);

    const parsedBody = JSON.parse(reqCaptured.body) as { event: string; locale: string };
    expect(parsedBody.event).toBe("RESERVATION_READY");
    expect(parsedBody.locale).toBe("ur");

    // Simulate persistent 502 outage -> retries up to attempt 5 -> DEAD_LETTER with sanitized last_error
    nextStatusCode = 502;
    const failKey = "whatsapp_fail_test_1";
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ($1, 'WEBHOOK', $2, $3::jsonb)`,
      [failKey, userId, JSON.stringify({ event: "RESERVATION_READY", title: "Retry test" })]
    );

    for (let attempt = 1; attempt <= 5; attempt++) {
      await pool.query(
        `UPDATE notification_outbox
         SET next_attempt_at = NOW() - interval '1 second'
         WHERE event_key = $1`,
        [failKey]
      );
      const batch = await dispatcher.dispatchBatch(10);
      if (attempt < 5) {
        expect(batch.retried).toBe(1);
      } else {
        expect(batch.deadLettered).toBe(1);
      }
    }

    const deadRow = await pool.query<{ status: string; last_error: string }>(
      `SELECT status, last_error FROM notification_outbox WHERE event_key = $1`,
      [failKey]
    );
    expect(deadRow.rows[0]?.status).toBe("DEAD_LETTER");
    expect(deadRow.rows[0]?.last_error).toContain("HTTP 502");
    expect(deadRow.rows[0]?.last_error).not.toContain(secretToken);
    expect(deadRow.rows[0]?.last_error).not.toContain(hmacSecret);
  });
});
