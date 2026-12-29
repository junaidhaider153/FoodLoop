import { createHash, randomUUID } from "node:crypto";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { ExpirySweepService } from "../../apps/worker/src/expiry/expiry-sweep.service.js";
import { ReservationEngineService } from "../../apps/api/src/modules/reservations/reservation-engine.service.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

describe("Ticket T2.7 — Worker Expiry Sweep & Idempotency Cleanup (T-10, T-20, T-21, T-31)", () => {
  let pool: pg.Pool;
  let sweep: ExpirySweepService;
  let reservationEngine: ReservationEngineService;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    pool = createTestPool(25);
    await ensureTestDatabaseSchema(pool);
    sweep = new ExpirySweepService(pool);
    reservationEngine = new ReservationEngineService(pool);
  });

  beforeEach(async () => {
    await resetTestDatabase(pool);
    delete process.env.WORKER_HEARTBEAT_URL;
  });

  afterAll(async () => {
    await pool.end();
    process.env = originalEnv;
  });

  async function seedApprovedActor(type: "FOOD_DONOR" | "RECIPIENT_NGO", tag: string) {
    const uid = randomUUID();
    const u = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [`sub_${uid}`, `${tag}_${uid.slice(0, 6)}@worker.test`, `User ${tag}`]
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

  async function seedDonation(donor: { userId: string; orgId: string; locationId: string }, total = 100) {
    const res = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id,
         title, total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', 'Sweep Test Biryani', $4::numeric(12,3), 'portion',
         'HOT_HELD_ABOVE_60C', 'Trays', NOW() - interval '1 hour',
         NOW() + interval '6 hours', NOW() + interval '3 hours', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donor.orgId, donor.locationId, donor.userId, total.toFixed(3)]
    );
    return res.rows[0]!.id;
  }

  it("T-10: double sweep and parallel sweep on expired holds release stock exactly once with zero duplicate outbox rows", async () => {
    const donor = await seedApprovedActor("FOOD_DONOR", "d_t10");
    const ngo = await seedApprovedActor("RECIPIENT_NGO", "n_t10");
    const donationId = await seedDonation(donor, 100);

    const created = await reservationEngine.create({
      donationId,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 35,
    });

    // Move hold_expires_at into the past
    await pool.query(
      `UPDATE reservations SET hold_expires_at = NOW() - interval '2 minutes' WHERE id = $1`,
      [created.reservation.id]
    );

    // Fire two concurrent sweeps simultaneously, followed by a third sequential sweep
    const [s1, s2] = await Promise.all([sweep.runSweep(), sweep.runSweep()]);
    const s3 = await sweep.runSweep();

    expect(s1.expiredHolds + s2.expiredHolds).toBe(1);
    expect(s3.expiredHolds).toBe(0);

    const dRow = await pool.query<{ committed_quantity: string }>(
      `SELECT committed_quantity FROM donations WHERE id = $1`,
      [donationId]
    );
    expect(Number(dRow.rows[0]!.committed_quantity)).toBe(0);

    const rRow = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [created.reservation.id]
    );
    expect(rRow.rows[0]).toEqual({ status: "EXPIRED", allocation_released: true });

    const outboxCount = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM notification_outbox WHERE event_key LIKE $1`,
      [`reservation_expired:${created.reservation.id}:%`]
    );
    expect(outboxCount.rows[0]!.c).toBe(1);
  });

  it("T-20, T-21 & overdue listing: expires accepted no-show with NO_SHOW event, revokes active token, escalates 24h silent handover to DISPUTED, and expires overdue listing", async () => {
    const donor = await seedApprovedActor("FOOD_DONOR", "d_t20");
    const ngo1 = await seedApprovedActor("RECIPIENT_NGO", "n_t20_1");
    const ngo2 = await seedApprovedActor("RECIPIENT_NGO", "n_t20_2");

    // 1. Accepted no-show on a listing whose deadline has passed (T-20)
    const noShowDonation = await seedDonation(donor, 100);
    const noShowRes = await reservationEngine.create({
      donationId: noShowDonation,
      recipientOrganizationId: ngo1.orgId,
      actorId: ngo1.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 40,
    });
    await reservationEngine.accept({
      donationId: noShowDonation,
      reservationId: noShowRes.reservation.id,
      donorOrganizationId: donor.orgId,
      actorId: donor.userId,
    });

    // Attach an active pickup token to verify revocation on no-show
    await pool.query(
      `INSERT INTO collection_tokens (reservation_id, qr_token_hash, fallback_pin_hash, issued_by, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + interval '1 hour')`,
      [
        noShowRes.reservation.id,
        createHash("sha256").update("qr1").digest("hex"),
        createHash("sha256").update("123456").digest("hex"),
        ngo1.userId,
      ]
    );

    // Move donation deadline past NOW()
    await pool.query(
      `UPDATE donations SET collection_deadline = NOW() - interval '5 minutes' WHERE id = $1`,
      [noShowDonation]
    );

    // 2. Half-confirmed reservation > 24h ago (T-21)
    const halfDonation = await seedDonation(donor, 80);
    const halfRes = await reservationEngine.create({
      donationId: halfDonation,
      recipientOrganizationId: ngo2.orgId,
      actorId: ngo2.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 25,
    });
    await reservationEngine.accept({
      donationId: halfDonation,
      reservationId: halfRes.reservation.id,
      donorOrganizationId: donor.orgId,
      actorId: donor.userId,
    });
    await pool.query(
      `UPDATE reservations
       SET donor_confirmed_handover_at = NOW() - interval '25 hours',
           donor_reported_quantity = 25
       WHERE id = $1`,
      [halfRes.reservation.id]
    );

    const summary = await sweep.runSweep();
    expect(summary.expiredNoShows).toBe(1);
    expect(summary.expiredListings).toBe(1);
    expect(summary.escalatedDisputes).toBe(1);

    // Verify no-show state: reservation EXPIRED, stock 0, token revoked, NO_SHOW event logged, listing EXPIRED
    const noShowCheck = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [noShowRes.reservation.id]
    );
    expect(noShowCheck.rows[0]).toEqual({ status: "EXPIRED", allocation_released: true });

    const noShowDonCheck = await pool.query<{ status: string; committed_quantity: string }>(
      `SELECT status, committed_quantity FROM donations WHERE id = $1`,
      [noShowDonation]
    );
    expect(noShowDonCheck.rows[0]!.status).toBe("EXPIRED");
    expect(Number(noShowDonCheck.rows[0]!.committed_quantity)).toBe(0);

    const tokenCheck = await pool.query<{ revoked_at: Date | null }>(
      `SELECT revoked_at FROM collection_tokens WHERE reservation_id = $1`,
      [noShowRes.reservation.id]
    );
    expect(tokenCheck.rows[0]!.revoked_at).not.toBeNull();

    const noShowEvt = await pool.query<{ event_type: string }>(
      `SELECT event_type FROM collection_events WHERE reservation_id = $1 AND event_type = 'NO_SHOW'`,
      [noShowRes.reservation.id]
    );
    expect(noShowEvt.rowCount).toBe(1);

    // Verify 24h half-confirmed reservation escalated to DISPUTED with stock frozen (25 committed)
    const halfCheck = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [halfRes.reservation.id]
    );
    expect(halfCheck.rows[0]).toEqual({ status: "DISPUTED", allocation_released: false });
    const halfDonCheck = await pool.query<{ committed_quantity: string }>(
      `SELECT committed_quantity FROM donations WHERE id = $1`,
      [halfDonation]
    );
    expect(Number(halfDonCheck.rows[0]!.committed_quantity)).toBe(25);

    // Second sweep is a pure idempotent no-op
    const repeat = await sweep.runSweep();
    expect(repeat.expiredNoShows).toBe(0);
    expect(repeat.expiredListings).toBe(0);
    expect(repeat.escalatedDisputes).toBe(0);
  });

  it("cleans up expired idempotency_keys in batches, preserves fresh keys, and pings WORKER_HEARTBEAT_URL", async () => {
    const ngo = await seedApprovedActor("RECIPIENT_NGO", "n_idem");

    await pool.query(
      `INSERT INTO idempotency_keys (key, actor_id, endpoint, request_hash, response_status, expires_at)
       VALUES
         ('old-key-1', $1, 'POST /donations/a/reservations', 'h1', 201, NOW() - interval '2 hours'),
         ('old-key-2', $1, 'POST /donations/b/reservations', 'h2', 201, NOW() - interval '1 minute'),
         ('fresh-key', $1, 'POST /donations/c/reservations', 'h3', 201, NOW() + interval '20 hours')`,
      [ngo.userId]
    );

    let heartbeatHits = 0;
    const hbServer = http.createServer((_req, res) => {
      heartbeatHits += 1;
      res.statusCode = 200;
      res.end("ok");
    });
    await new Promise<void>((resolve) => hbServer.listen(0, "127.0.0.1", () => resolve()));
    const addr = hbServer.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    process.env.WORKER_HEARTBEAT_URL = `http://127.0.0.1:${port}/ping`;

    try {
      const summary = await sweep.runSweep();
      expect(summary.deletedIdempotencyKeys).toBe(2);
      expect(summary.heartbeatPinged).toBe(true);
      expect(heartbeatHits).toBe(1);

      const remaining = await pool.query<{ key: string }>(
        `SELECT key FROM idempotency_keys`
      );
      expect(remaining.rows.map((r) => r.key)).toEqual(["fresh-key"]);
    } finally {
      await new Promise<void>((resolve) => hbServer.close(() => resolve()));
    }
  });
});
