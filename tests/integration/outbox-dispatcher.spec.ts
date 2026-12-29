import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { ReservationEngineService } from "../../apps/api/src/modules/reservations/reservation-engine.service.js";
import { OutboxDispatcherService } from "../../apps/worker/src/outbox/outbox-dispatcher.service.js";
import { SmtpOutboxChannel } from "../../apps/worker/src/outbox/smtp-outbox.channel.js";
import {
  WebPushOutboxChannel,
  generateVapidKeys,
} from "../../apps/worker/src/outbox/web-push-outbox.channel.js";
import { LocalPushTestServer } from "../helpers/local-push-server.js";
import { LocalSmtpTestServer } from "../helpers/local-smtp-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

function generateTestBrowserPushKeys() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}

describe("Ticket T2.6 — Transactional Outbox Dispatcher (T-16 SMTP Outage, Backoff, DEAD_LETTER & VAPID Web Push)", () => {
  let pool: pg.Pool;
  let smtpServer: LocalSmtpTestServer;
  let pushServer: LocalPushTestServer;
  let dispatcher: OutboxDispatcherService;
  let reservationEngine: ReservationEngineService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(20);
    await ensureTestDatabaseSchema(pool);

    smtpServer = new LocalSmtpTestServer();
    await smtpServer.start();

    pushServer = new LocalPushTestServer();
    await pushServer.start();

    const vapid = generateVapidKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.VAPID_SUBJECT = "mailto:ops@foodloop.local";
    process.env.EMAIL_FROM = "noreply@foodloop.local";

    dispatcher = new OutboxDispatcherService(
      pool,
      new SmtpOutboxChannel(pool),
      new WebPushOutboxChannel(pool, pushServer.agent)
    );
    reservationEngine = new ReservationEngineService(pool);
  });

  beforeEach(async () => {
    await resetTestDatabase(pool);
    smtpServer.clear();
    pushServer.clear();
    pushServer.nextStatus = 201;
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(smtpServer.port);
  });

  afterAll(async () => {
    await pushServer.stop();
    await smtpServer.stop();
    await pool.end();
    process.env = originalEnv;
  });

  async function seedActor(type: "FOOD_DONOR" | "RECIPIENT_NGO", tag: string) {
    const uid = randomUUID();
    const u = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [`sub_${uid}`, `${tag}@outbox.test`, `User ${tag}`]
    );
    const o = await pool.query<{ id: string }>(
      `INSERT INTO organizations (
         type, legal_name, display_name, pfa_license_number, pcc_registration_number,
         contact_phone, contact_email, verification_status, verification_expires_at
       )
       VALUES ($1, $2, $3, 'PFA-1', $4, '+923001112233', $5, 'APPROVED', NOW() + interval '90 days')
       RETURNING id`,
      [type, `Legal ${tag}`, `Org ${tag}`, type === "RECIPIENT_NGO" ? "PCC-1" : null, `${tag}@org.test`]
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
       VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [o.rows[0]!.id, u.rows[0]!.id]
    );
    const l = await pool.query<{ id: string }>(
      `INSERT INTO organization_locations (
         organization_id, city, area_public_label, exact_address, location, public_location
       )
       VALUES ($1, 'Lahore', 'Gulberg', 'Plot 1', ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326), ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326))
       RETURNING id`,
      [o.rows[0]!.id]
    );
    return { userId: u.rows[0]!.id, orgId: o.rows[0]!.id, locationId: l.rows[0]!.id };
  }

  it("T-16: SMTP outage does not fail reservation commit; retries with exponential backoff and moves to DEAD_LETTER at attempt 5", async () => {
    const donor = await seedActor("FOOD_DONOR", "donor_t16");
    const ngo = await seedActor("RECIPIENT_NGO", "ngo_t16");

    const donRes = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id,
         title, total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Outbox Biryani', 50, 'portion',
         'HOT_HELD_ABOVE_60C', 'Trays', NOW() - interval '1 hour',
         NOW() + interval '6 hours', NOW() + interval '3 hours', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donor.orgId, donor.locationId, donor.userId]
    );

    // Simulate SMTP completely offline (closed port 1)
    process.env.SMTP_PORT = "1";

    // Reservation STILL commits 201 cleanly (ADR-005, T-16)
    const created = await reservationEngine.create({
      donationId: donRes.rows[0]!.id,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 20,
    });
    expect(created.status).toBe(201);

    // Dispatch attempts 1..4 -> FAILED_RETRY with exponential backoff (15s, 30s, 60s, 120s)
    for (let attempt = 1; attempt <= 4; attempt++) {
      await pool.query(`UPDATE notification_outbox SET next_attempt_at = NOW() - interval '1 second'`);
      const res = await dispatcher.dispatchBatch();
      expect(res.claimed).toBe(1);
      expect(res.retried).toBe(1);
      expect(res.deadLettered).toBe(0);

      const row = await pool.query<{ status: string; attempts: number; delay_secs: number }>(
        `SELECT status, attempts, EXTRACT(EPOCH FROM (next_attempt_at - NOW()))::int AS delay_secs
         FROM notification_outbox LIMIT 1`
      );
      expect(row.rows[0]!.status).toBe("FAILED_RETRY");
      expect(row.rows[0]!.attempts).toBe(attempt);
      const expectedBackoff = 15 * Math.pow(2, attempt - 1);
      expect(row.rows[0]!.delay_secs).toBeGreaterThanOrEqual(expectedBackoff - 3);
      expect(row.rows[0]!.delay_secs).toBeLessThanOrEqual(expectedBackoff + 3);
    }

    // Attempt 5 -> DEAD_LETTER
    await pool.query(`UPDATE notification_outbox SET next_attempt_at = NOW() - interval '1 second'`);
    const finalTry = await dispatcher.dispatchBatch();
    expect(finalTry.deadLettered).toBe(1);

    const deadRow = await pool.query<{ status: string; attempts: number; last_error: string }>(
      `SELECT status, attempts, last_error FROM notification_outbox LIMIT 1`
    );
    expect(deadRow.rows[0]!.status).toBe("DEAD_LETTER");
    expect(deadRow.rows[0]!.attempts).toBe(5);
    expect(deadRow.rows[0]!.last_error).toBeTruthy();

    // Restore healthy SMTP and enqueue a fresh email -> delivers cleanly over SMTP
    process.env.SMTP_PORT = String(smtpServer.port);
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ('test_email_ok', 'EMAIL', $1, $2::jsonb)`,
      [donor.userId, JSON.stringify({ event: "RESERVATION_REQUESTED", body: "Hello Donor!" })]
    );
    const okBatch = await dispatcher.dispatchBatch();
    expect(okBatch.delivered).toBe(1);
    expect(smtpServer.messages).toHaveLength(1);
    expect(smtpServer.messages[0]!.decoded).toContain("Hello Donor!");
  });

  it("delivers VAPID-signed WEB_PUSH notifications end-to-end, reclaims expired PROCESSING locks, and purges 410 stale subscriptions", async () => {
    const ngo = await seedActor("RECIPIENT_NGO", "ngo_push");
    const keys = generateTestBrowserPushKeys();

    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh_key, auth_key, user_agent)
       VALUES ($1, $2, $3, $4, 'Test Android Chrome')`,
      [ngo.userId, `${pushServer.baseUrl}/push/device-1`, keys.p256dh, keys.auth]
    );

    // Enqueue a WEB_PUSH row AND simulate a crashed worker row (PROCESSING with expired locked_until)
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload, status, locked_until)
       VALUES
         ('push_live_1', 'WEB_PUSH', $1, $2::jsonb, 'PENDING', NULL),
         ('push_reclaim_2', 'WEB_PUSH', $1, $3::jsonb, 'PROCESSING', NOW() - interval '1 minute')`,
      [
        ngo.userId,
        JSON.stringify({ event: "NEW_LISTING_NEARBY", title: "Fresh Biryani", body: "50 portions nearby" }),
        JSON.stringify({ event: "RESERVATION_ACCEPTED", title: "Accepted", body: "Pickup pass ready" }),
      ]
    );

    const res = await dispatcher.dispatchBatch();
    expect(res.claimed).toBe(2);
    expect(res.delivered).toBe(2);
    expect(pushServer.received).toHaveLength(2);
    for (const req of pushServer.received) {
      expect(req.authorization).toMatch(/^vapid /i);
      expect(req.contentEncoding).toBe("aes128gcm");
      expect(req.bodyLength).toBeGreaterThan(0);
    }

    // 410 Gone subscription is purged automatically without dead-lettering
    pushServer.clear();
    pushServer.nextStatus = 410;
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ('push_gone_3', 'WEB_PUSH', $1, $2::jsonb)`,
      [ngo.userId, JSON.stringify({ event: "NEW_LISTING_NEARBY", title: "Gone test" })]
    );

    const goneRes = await dispatcher.dispatchBatch();
    expect(goneRes.delivered).toBe(1);
    const subsLeft = await pool.query<{ c: number }>(`SELECT COUNT(*)::int AS c FROM push_subscriptions`);
    expect(subsLeft.rows[0]!.c).toBe(0);
  });
});
