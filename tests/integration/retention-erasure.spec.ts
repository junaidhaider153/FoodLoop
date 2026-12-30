import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  GetObjectCommand,
  PutObjectCommand,
  RetentionPurgeService,
  S3Client,
  loadPunjabRetentionPolicy,
} from "../../apps/worker/src/retention/retention-purge.service.js";
import { eraseUserAccount } from "../../scripts/admin-erase-user.mjs";
import { LocalS3TestServer } from "../helpers/local-s3-server.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SECURITY_TXT_PATH = path.resolve(
  __dirname,
  "../../apps/web/public/.well-known/security.txt"
);

describe("Ticket T3.8 — Document Retention Purge, Operator Account Erasure (T-37) & Security Contact", () => {
  let pool: pg.Pool;
  let s3Server: LocalS3TestServer;
  let s3Client: S3Client;
  let purgeService: RetentionPurgeService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(10);
    await ensureTestDatabaseSchema(pool);

    s3Server = new LocalS3TestServer();
    const endpoint = await s3Server.start();

    process.env.S3_ENDPOINT = endpoint;
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ACCESS_KEY = "foodloop_s3";
    process.env.S3_SECRET_KEY = "foodloop_s3_dev_secret";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_BUCKET_PRIVATE_DOCS = "foodloop-private-docs";

    s3Client = new S3Client({
      region: "us-east-1",
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: "foodloop_s3",
        secretAccessKey: "foodloop_s3_dev_secret",
      },
    });

    purgeService = new RetentionPurgeService(pool, s3Client);
  });

  beforeEach(async () => {
    await resetTestDatabase(pool);
  });

  afterAll(async () => {
    s3Client.destroy();
    await s3Server.stop();
    await pool.end();
    process.env = originalEnv;
  });

  it("purges expired REJECTED (>90d) and SUSPENDED (>365d) verification docs from S3 & DB with audit trail while keeping fresh docs", async () => {
    const policy = loadPunjabRetentionPolicy();
    expect(policy.rejectedApplicationDays).toBe(90);
    expect(policy.closedOrSuspendedOrgDays).toBe(365);

    const uploader = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name)
       VALUES ('ret_u1', 'ret@test.local', 'Uploader') RETURNING id`
    );

    async function seedOrgWithDoc(opts: {
      status: "REJECTED" | "SUSPENDED";
      ageDays: number;
      key: string;
    }) {
      const org = await pool.query<{ id: string }>(
        `INSERT INTO organizations (
           type, legal_name, display_name, contact_phone, contact_email,
           verification_status, updated_at
         )
         VALUES (
           'FOOD_DONOR', $1, $1, '+923001112233', $2,
           $3::verification_status, NOW() - make_interval(days => $4)
         )
         RETURNING id`,
        [`Org ${opts.key}`, `${opts.key}@org.test`, opts.status, opts.ageDays]
      );

      await s3Client.send(
        new PutObjectCommand({
          Bucket: "foodloop-private-docs",
          Key: opts.key,
          Body: Buffer.from("%PDF-1.4\n%retention-test\n%%EOF"),
          ContentType: "application/pdf",
        })
      );

      const doc = await pool.query<{ id: string }>(
        `INSERT INTO verification_documents (
           organization_id, uploaded_by, doc_type, private_object_key,
           detected_mime_type, file_size_bytes, sha256_checksum
         )
         VALUES ($1, $2, 'PFA_LICENSE', $3, 'application/pdf', 29, repeat('a', 64))
         RETURNING id`,
        [org.rows[0]!.id, uploader.rows[0]!.id, opts.key]
      );
      return { orgId: org.rows[0]!.id, docId: doc.rows[0]!.id, key: opts.key };
    }

    const oldRejected = await seedOrgWithDoc({ status: "REJECTED", ageDays: 95, key: "old-rej.pdf" });
    const freshRejected = await seedOrgWithDoc({ status: "REJECTED", ageDays: 10, key: "fresh-rej.pdf" });
    const oldSuspended = await seedOrgWithDoc({ status: "SUSPENDED", ageDays: 370, key: "old-susp.pdf" });

    const summary = await purgeService.runPurge();
    expect(summary.stampedRejected).toBe(2);
    expect(summary.stampedSuspended).toBe(1);
    expect(summary.purged).toBe(2);
    expect(summary.failed).toBe(0);

    // Only freshRejected remains in DB and S3
    const remaining = await pool.query<{ id: string }>(`SELECT id FROM verification_documents`);
    expect(remaining.rows.map((r) => r.id)).toEqual([freshRejected.docId]);

    await expect(
      s3Client.send(new GetObjectCommand({ Bucket: "foodloop-private-docs", Key: oldRejected.key }))
    ).rejects.toThrow();
    await expect(
      s3Client.send(new GetObjectCommand({ Bucket: "foodloop-private-docs", Key: oldSuspended.key }))
    ).rejects.toThrow();
    const freshObj = await s3Client.send(
      new GetObjectCommand({ Bucket: "foodloop-private-docs", Key: freshRejected.key })
    );
    expect(freshObj.$metadata.httpStatusCode).toBe(200);

    // Audit entries written for both purged docs
    const audits = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM audit_logs WHERE action = 'VERIFICATION_DOCUMENT_PURGED'`
    );
    expect(audits.rows[0]!.c).toBe(2);
  });

  it("T-37: eraseUserAccount anonymizes PII & deletes tokens/subscriptions while preserving immutable events & COMPLETED totals", async () => {
    const donorUser = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name, phone, password_hash)
       VALUES ('sub_donor_e', 'donor.erase@test.local', 'Donor Owner', '+923001110000', 'hashed_pw')
       RETURNING id`
    );
    const targetUser = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name, phone, password_hash, email_verified_at)
       VALUES ('sub_target_e', 'sana.private@test.local', 'Sana Private Name', '+923009998888', 'secret_argon2_hash', NOW())
       RETURNING id`
    );
    const targetId = targetUser.rows[0]!.id;

    const donorOrg = await pool.query<{ id: string }>(
      `INSERT INTO organizations (type, legal_name, display_name, contact_phone, contact_email, verification_status)
       VALUES ('FOOD_DONOR', 'Donor Legal', 'Donor', '+923001110000', 'd@t.test', 'APPROVED') RETURNING id`
    );
    const ngoOrg = await pool.query<{ id: string }>(
      `INSERT INTO organizations (type, legal_name, display_name, contact_phone, contact_email, verification_status)
       VALUES ('RECIPIENT_NGO', 'NGO Legal', 'NGO', '+923002220000', 'n@t.test', 'APPROVED') RETURNING id`
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
       VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [ngoOrg.rows[0]!.id, targetId]
    );
    const loc = await pool.query<{ id: string }>(
      `INSERT INTO organization_locations (organization_id, city, area_public_label, exact_address, location, public_location)
       VALUES ($1, 'Lahore', 'Gulberg', 'Plot 1', ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326), ST_SetSRID(ST_MakePoint(74.34, 31.51), 4326))
       RETURNING id`,
      [donorOrg.rows[0]!.id]
    );
    const don = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id, title,
         total_quantity, committed_quantity, collected_quantity, quantity_unit,
         storage_condition, packaging_condition, prepared_at, food_expiry_at, collection_deadline,
         donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Historical Rescue', 50, 30, 30, 'portion',
         'HOT_HELD_ABOVE_60C', 'Trays', NOW() - interval '3 hours',
         NOW() + interval '3 hours', NOW() + interval '1 hour', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donorOrg.rows[0]!.id, loc.rows[0]!.id, donorUser.rows[0]!.id]
    );
    const res = await pool.query<{ id: string }>(
      `INSERT INTO reservations (
         donation_id, recipient_organization_id, requested_by,
         requested_quantity, collected_quantity, quantity_unit, status,
         collector_name, collector_phone,
         donor_confirmed_handover_at, recipient_confirmed_receipt_at
       )
       VALUES ($1, $2, $3, 30, 30, 'portion', 'COMPLETED', 'Driver Tariq', '+923007776666', NOW() - interval '1 hour', NOW())
       RETURNING id`,
      [don.rows[0]!.id, ngoOrg.rows[0]!.id, targetId]
    );
    await pool.query(
      `INSERT INTO collection_events (reservation_id, actor_id, event_type, from_status, to_status, observed_quantity)
       VALUES ($1, $2, 'RECIPIENT_RECEIPT', 'ACCEPTED', 'COMPLETED', 30)`,
      [res.rows[0]!.id, targetId]
    );
    await pool.query(
      `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
       VALUES ($1, 'REFRESH', $2, NOW() + interval '30 days')`,
      [targetId, `tok_${randomUUID()}`]
    );
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh_key, auth_key)
       VALUES ($1, 'https://push.example/dev1', 'key1', 'auth1')`,
      [targetId]
    );
    await pool.query(
      `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
       VALUES ($1, 'RESERVATION_COMPLETED', 'reservation', $2, 'Done', 'Completed')`,
      [targetId, res.rows[0]!.id]
    );
    await pool.query(
      `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
       VALUES ('erase_pending_outbox', 'EMAIL', $1, '{"body":"pending"}'::jsonb)`,
      [targetId]
    );

    const erased = await eraseUserAccount(pool, {
      email: "sana.private@test.local",
      reason: "User submitted erasure request",
    });
    expect(erased.revokedAuthTokens).toBe(1);
    expect(erased.removedPushSubscriptions).toBe(1);
    expect(erased.removedNotifications).toBe(1);
    expect(erased.removedUnsentOutbox).toBe(1);
    expect(erased.clearedClosedReservations).toBe(1);

    // Verify PII anonymized & account deactivated
    const uAfter = await pool.query<{
      email: string;
      full_name: string;
      phone: string | null;
      password_hash: string | null;
      account_status: string;
    }>(
      `SELECT email, full_name, phone, password_hash, account_status FROM user_profiles WHERE id = $1`,
      [targetId]
    );
    expect(uAfter.rows[0]!.email).toMatch(/^erased\+[0-9a-f]+@erased\.foodloop\.invalid$/);
    expect(uAfter.rows[0]!.full_name).toBe("Erased User");
    expect(uAfter.rows[0]!.phone).toBeNull();
    expect(uAfter.rows[0]!.password_hash).toBeNull();
    expect(uAfter.rows[0]!.account_status).toBe("DEACTIVATED");

    // Verify collector PII cleared on closed reservation while COMPLETED 30.000 total & collection_events remain intact!
    const histAfter = await pool.query<{
      status: string;
      collected: string;
      collector_name: string | null;
      collector_phone: string | null;
      events_count: number;
      erasure_audits: number;
    }>(
      `SELECT r.status, r.collected_quantity::text AS collected,
              r.collector_name, r.collector_phone,
              (SELECT COUNT(*)::int FROM collection_events WHERE reservation_id = r.id) AS events_count,
              (SELECT COUNT(*)::int FROM audit_logs WHERE entity_id = $2 AND action = 'USER_ACCOUNT_ERASED') AS erasure_audits
       FROM reservations r WHERE r.id = $1`,
      [res.rows[0]!.id, targetId]
    );
    expect(histAfter.rows[0]).toEqual({
      status: "COMPLETED",
      collected: "30.000",
      collector_name: null,
      collector_phone: null,
      events_count: 1,
      erasure_audits: 1,
    });

    // Verify RFC 9116 security.txt exists
    const secTxt = fs.readFileSync(SECURITY_TXT_PATH, "utf8");
    expect(secTxt).toContain("Contact: mailto:");
    expect(secTxt).toContain("Expires:");
  });
});
