import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type pg from "pg";
import { ReservationEngineService } from "../../apps/api/src/modules/reservations/reservation-engine.service.js";
import { ReservationEngineError } from "../../apps/api/src/modules/reservations/reservation.errors.js";
import {
  createTestPool,
  ensureTestDatabaseSchema,
  resetTestDatabase,
} from "../helpers/test-db.js";

interface SeedActor {
  userId: string;
  orgId: string;
  locationId: string;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx] ?? 0;
}

describe("Phase 0 Concurrency & Invariant Proof Suite (Gate G0)", () => {
  let pool: pg.Pool;
  let engine: ReservationEngineService;

  beforeAll(async () => {
    pool = createTestPool(65);
    await ensureTestDatabaseSchema(pool);
    engine = new ReservationEngineService(pool);
  });

  beforeEach(async () => {
    await resetTestDatabase(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function seedUserAndOrg(opts: {
    type: "FOOD_DONOR" | "RECIPIENT_NGO";
    verificationStatus?: "PENDING_SUBMISSION" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "SUSPENDED";
    verificationExpiresAt?: Date | null;
    label?: string;
  }): Promise<SeedActor> {
    const uid = randomUUID();
    const status = opts.verificationStatus ?? "APPROVED";
    const expiresAt = opts.verificationExpiresAt ?? new Date(Date.now() + 90 * 86_400_000);
    const tag = opts.label ?? uid.slice(0, 8);

    const userRes = await pool.query<{ id: string }>(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [`sub_${uid}`, `${tag}_${uid.slice(0, 6)}@foodloop.test`, `Test User ${tag}`]
    );
    const userId = userRes.rows[0]!.id;

    const orgRes = await pool.query<{ id: string }>(
      `INSERT INTO organizations (
         type, legal_name, display_name, pfa_license_number, pcc_registration_number,
         contact_phone, contact_email, verification_status, verification_expires_at
       )
       VALUES ($1, $2, $3, $4, $5, '+923001112233', $6, $7, $8)
       RETURNING id`,
      [
        opts.type,
        `Org ${tag} Legal`,
        `Org ${tag}`,
        `PFA-${tag}`,
        opts.type === "RECIPIENT_NGO" ? `PCC-${tag}` : null,
        `org_${uid.slice(0, 6)}@foodloop.test`,
        status,
        expiresAt,
      ]
    );
    const orgId = orgRes.rows[0]!.id;

    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
       VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [orgId, userId]
    );

    const locRes = await pool.query<{ id: string }>(
      `INSERT INTO organization_locations (
         organization_id, city, area_public_label, exact_address, location, public_location
       )
       VALUES (
         $1, 'Lahore', 'Gulberg III', 'Plot 14 Main Blvd',
         ST_SetSRID(ST_MakePoint(74.3441, 31.5102), 4326),
         ST_SetSRID(ST_MakePoint(74.3440, 31.5120), 4326)
       )
       RETURNING id`,
      [orgId]
    );

    return { userId, orgId, locationId: locRes.rows[0]!.id };
  }

  async function seedDonation(
    donor: SeedActor,
    opts?: {
      totalQuantity?: number;
      quantityUnit?: "kg" | "litre" | "portion" | "pack" | "box" | "tray";
      autoAcceptVerifiedNgos?: boolean;
      collectionDeadlineMsFromNow?: number;
      foodExpiryMsFromNow?: number;
      status?: "DRAFT" | "PUBLISHED" | "WITHDRAWN" | "EXPIRED" | "ARCHIVED";
    }
  ): Promise<string> {
    const now = Date.now();
    const preparedAt = new Date(now - 3_600_000);
    const collectionDeadline = new Date(now + (opts?.collectionDeadlineMsFromNow ?? 3 * 3_600_000));
    const foodExpiryAt = new Date(
      Math.max(collectionDeadline.getTime() + 60_000, now + (opts?.foodExpiryMsFromNow ?? 6 * 3_600_000))
    );

    const res = await pool.query<{ id: string }>(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id,
         title, total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, auto_accept_verified_ngos,
         donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS',
         'Chicken Biryani Trays', $4::numeric(12,3), $5, 'HOT_HELD_ABOVE_60C', 'Sealed food-grade trays',
         $6, $7, $8, $9,
         NOW(), $10, NOW()
       )
       RETURNING id`,
      [
        donor.orgId,
        donor.locationId,
        donor.userId,
        (opts?.totalQuantity ?? 100).toFixed(3),
        opts?.quantityUnit ?? "portion",
        preparedAt,
        foodExpiryAt,
        collectionDeadline,
        opts?.autoAcceptVerifiedNgos ?? false,
        opts?.status ?? "PUBLISHED",
      ]
    );
    return res.rows[0]!.id;
  }

  async function getDonationQuantities(donationId: string) {
    const res = await pool.query<{
      total_quantity: string;
      committed_quantity: string;
      collected_quantity: string;
    }>(
      `SELECT total_quantity, committed_quantity, collected_quantity
       FROM donations WHERE id = $1`,
      [donationId]
    );
    const row = res.rows[0]!;
    return {
      total: Number(row.total_quantity),
      committed: Number(row.committed_quantity),
      collected: Number(row.collected_quantity),
    };
  }

  it("T-23 & T-18: verifies 17 tables, SRID 4326, public GiST index, CHECK constraints, and append-only triggers", async () => {
    const tablesRes = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_type = 'BASE TABLE'
         AND table_name <> 'spatial_ref_sys'
       ORDER BY table_name`
    );
    expect(tablesRes.rows.map((r) => r.table_name)).toHaveLength(17);

    const sridRes = await pool.query<{ f_geometry_column: string; srid: number }>(
      `SELECT f_geometry_column, srid
       FROM geometry_columns
       WHERE f_table_schema = 'public' AND f_table_name = 'organization_locations'
       ORDER BY f_geometry_column`
    );
    expect(sridRes.rows).toEqual([
      { f_geometry_column: "location", srid: 4326 },
      { f_geometry_column: "public_location", srid: 4326 },
    ]);

    const idxRes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = 'org_locations_public_geog_idx'`
    );
    expect(idxRes.rowCount).toBe(1);

    // Verify append-only triggers block UPDATE and DELETE on audit_logs and collection_events
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_t18" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_t18" });
    const donationId = await seedDonation(donor, { totalQuantity: 50 });

    const created = await engine.create({
      donationId,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 10,
    });

    await expect(
      pool.query(`UPDATE audit_logs SET reason = 'tampered' WHERE entity_id = $1`, [created.reservation.id])
    ).rejects.toThrow(/append-only/i);
    await expect(
      pool.query(`DELETE FROM audit_logs WHERE entity_id = $1`, [created.reservation.id])
    ).rejects.toThrow(/append-only/i);
    await expect(
      pool.query(`UPDATE collection_events SET notes = 'tampered' WHERE reservation_id = $1`, [created.reservation.id])
    ).rejects.toThrow(/append-only/i);
    await expect(
      pool.query(`DELETE FROM collection_events WHERE reservation_id = $1`, [created.reservation.id])
    ).rejects.toThrow(/append-only/i);

    // Verify DB CHECK constraint blocks committed_quantity > total_quantity
    await expect(
      pool.query(`UPDATE donations SET committed_quantity = 999 WHERE id = $1`, [donationId])
    ).rejects.toThrow(/donations_committed_lte_total/);
  });

  it("T-03 & 30+40+30+10 scenario: exact 100 portions allocated across 3 NGOs, 4th NGO gets 409 INSUFFICIENT_QUANTITY", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_100" });
    const ngos = await Promise.all([
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_30a" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_40" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_30b" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_10" }),
    ]);
    const donationId = await seedDonation(donor, { totalQuantity: 100 });

    // Parallel exact 30 + 40 + 30 fills 100 portions cleanly
    const firstThree = await Promise.all([
      engine.create({ donationId, recipientOrganizationId: ngos[0]!.orgId, actorId: ngos[0]!.userId, idempotencyKey: randomUUID(), requestedQuantity: 30 }),
      engine.create({ donationId, recipientOrganizationId: ngos[1]!.orgId, actorId: ngos[1]!.userId, idempotencyKey: randomUUID(), requestedQuantity: 40 }),
      engine.create({ donationId, recipientOrganizationId: ngos[2]!.orgId, actorId: ngos[2]!.userId, idempotencyKey: randomUUID(), requestedQuantity: 30 }),
    ]);
    expect(firstThree.every((r) => r.status === 201)).toBe(true);

    // 4th NGO requesting 10 receives 409 INSUFFICIENT_QUANTITY
    let overflowErr: unknown;
    try {
      await engine.create({
        donationId,
        recipientOrganizationId: ngos[3]!.orgId,
        actorId: ngos[3]!.userId,
        idempotencyKey: randomUUID(),
        requestedQuantity: 10,
      });
    } catch (err) {
      overflowErr = err;
    }
    expect(overflowErr).toBeInstanceOf(ReservationEngineError);
    expect((overflowErr as ReservationEngineError).getStatus()).toBe(409);
    expect((overflowErr as ReservationEngineError).code).toBe("INSUFFICIENT_QUANTITY");

    const qty = await getDonationQuantities(donationId);
    expect(qty.committed).toBe(100);
    expect(qty.collected).toBe(0);

    // Also run all 4 (30, 40, 30, 10) simultaneously on a second 100-portion listing
    const donationId2 = await seedDonation(donor, { totalQuantity: 100 });
    const ngos2 = await Promise.all([
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "race_30a" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "race_40" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "race_30b" }),
      seedUserAndOrg({ type: "RECIPIENT_NGO", label: "race_10" }),
    ]);
    const qtys = [30, 40, 30, 10];
    const settled = await Promise.allSettled(
      ngos2.map((n, i) =>
        engine.create({
          donationId: donationId2,
          recipientOrganizationId: n.orgId,
          actorId: n.userId,
          idempotencyKey: randomUUID(),
          requestedQuantity: qtys[i]!,
        })
      )
    );
    const fulfilled = settled.filter((s) => s.status === "fulfilled");
    const rejected = settled.filter((s) => s.status === "rejected");
    expect(fulfilled.length).toBe(3);
    expect(rejected.length).toBe(1);
    const rejErr = (rejected[0] as PromiseRejectedResult).reason as ReservationEngineError;
    expect(rejErr.getStatus()).toBe(409);
    expect(rejErr.code).toBe("INSUFFICIENT_QUANTITY");

    const sumFulfilled = fulfilled.reduce(
      (acc, f) => acc + Number((f as PromiseFulfilledResult<Awaited<ReturnType<typeof engine.create>>>).value.reservation.requestedQuantity),
      0
    );
    const qty2 = await getDonationQuantities(donationId2);
    expect(qty2.committed).toBe(sumFulfilled);
    expect(qty2.committed).toBeLessThanOrEqual(100);
  });

  it("T-04: 50 parallel NGOs race for 100 portions (5-15 each) with zero over-allocation and zero deadlocks", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_50" });
    const donationId = await seedDonation(donor, { totalQuantity: 100 });
    const ngos = await Promise.all(
      Array.from({ length: 50 }, (_, i) => seedUserAndOrg({ type: "RECIPIENT_NGO", label: `ngo_${i}` }))
    );

    // Deterministic pseudo-random quantities between 5 and 15
    const requested = ngos.map((_, i) => 5 + ((i * 7 + 3) % 11));
    const latenciesMs: number[] = [];

    const results = await Promise.allSettled(
      ngos.map(async (ngo, i) => {
        const t0 = performance.now();
        try {
          const res = await engine.create({
            donationId,
            recipientOrganizationId: ngo.orgId,
            actorId: ngo.userId,
            idempotencyKey: randomUUID(),
            requestedQuantity: requested[i]!,
          });
          latenciesMs.push(performance.now() - t0);
          return res;
        } catch (err) {
          latenciesMs.push(performance.now() - t0);
          throw err;
        }
      })
    );

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded.length).toBeGreaterThan(0);
    expect(failed.length).toBeGreaterThan(0);

    for (const f of failed) {
      const err = (f as PromiseRejectedResult).reason;
      expect(err).toBeInstanceOf(ReservationEngineError);
      expect((err as ReservationEngineError).getStatus()).toBe(409);
      expect((err as ReservationEngineError).code).toBe("INSUFFICIENT_QUANTITY");
    }

    const dbRes = await pool.query<{ active_sum: string; row_count: number }>(
      `SELECT COALESCE(SUM(requested_quantity), 0)::text AS active_sum, COUNT(*)::int AS row_count
       FROM reservations
       WHERE donation_id = $1 AND allocation_released = false`,
      [donationId]
    );
    const activeSum = Number(dbRes.rows[0]!.active_sum);
    const qty = await getDonationQuantities(donationId);

    expect(dbRes.rows[0]!.row_count).toBe(succeeded.length);
    expect(qty.committed).toBe(activeSum);
    expect(qty.committed).toBeGreaterThan(0);
    expect(qty.committed).toBeLessThanOrEqual(100);
    expect(qty.collected).toBeLessThanOrEqual(qty.committed);

    const sorted = [...latenciesMs].sort((a, b) => a - b);
    console.log(
      `[T-04 METRICS] 50 parallel NGOs -> succeeded=${succeeded.length}, conflicts=${failed.length}, committed=${qty.committed}/100, p50=${percentile(sorted, 50).toFixed(1)}ms, p95=${percentile(sorted, 95).toFixed(1)}ms`
    );
  });

  it("T-05, T-06 & T-31: 10x parallel idempotency storm creates 1 reservation; altered payload gets 422; different listing succeeds", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_idem" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_idem" });
    const donation1 = await seedDonation(donor, { totalQuantity: 100 });
    const donation2 = await seedDonation(donor, { totalQuantity: 100 });
    const sharedKey = randomUUID();

    // 10 parallel identical requests
    const storm = await Promise.all(
      Array.from({ length: 10 }, () =>
        engine.create({
          donationId: donation1,
          recipientOrganizationId: ngo.orgId,
          actorId: ngo.userId,
          idempotencyKey: sharedKey,
          requestedQuantity: 25,
        })
      )
    );

    const uniqueIds = new Set(storm.map((r) => r.reservation.id));
    expect(uniqueIds.size).toBe(1);
    expect(storm.filter((r) => !r.replayed)).toHaveLength(1);
    expect(storm.filter((r) => r.replayed)).toHaveLength(9);

    const qty1 = await getDonationQuantities(donation1);
    expect(qty1.committed).toBe(25);

    // T-06: Same key on same donation with altered quantity -> 422 IDEMPOTENCY_PAYLOAD_MISMATCH
    let mismatchErr: unknown;
    try {
      await engine.create({
        donationId: donation1,
        recipientOrganizationId: ngo.orgId,
        actorId: ngo.userId,
        idempotencyKey: sharedKey,
        requestedQuantity: 30,
      });
    } catch (err) {
      mismatchErr = err;
    }
    expect(mismatchErr).toBeInstanceOf(ReservationEngineError);
    expect((mismatchErr as ReservationEngineError).getStatus()).toBe(422);
    expect((mismatchErr as ReservationEngineError).code).toBe("IDEMPOTENCY_PAYLOAD_MISMATCH");

    // T-31: Same key on a DIFFERENT donation -> treated as a new request (concrete path scoping)
    const secondListingRes = await engine.create({
      donationId: donation2,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: sharedKey,
      requestedQuantity: 25,
    });
    expect(secondListingRes.replayed).toBe(false);
    expect(secondListingRes.reservation.id).not.toBe(storm[0]!.reservation.id);
    expect((await getDonationQuantities(donation2)).committed).toBe(25);
  });

  it("T-07 & T-19: one NGO firing 8 parallel requests across 8 listings gets exactly 3 holds and 5x 409 HOLD_LIMIT_REACHED", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_cap3" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_cap3" });
    const donations = await Promise.all(
      Array.from({ length: 8 }, () => seedDonation(donor, { totalQuantity: 50 }))
    );

    const settled = await Promise.allSettled(
      donations.map((donationId) =>
        engine.create({
          donationId,
          recipientOrganizationId: ngo.orgId,
          actorId: ngo.userId,
          idempotencyKey: randomUUID(),
          requestedQuantity: 10,
        })
      )
    );

    const ok = settled.filter((s) => s.status === "fulfilled");
    const blocked = settled.filter((s) => s.status === "rejected");
    expect(ok).toHaveLength(3);
    expect(blocked).toHaveLength(5);
    for (const b of blocked) {
      const err = (b as PromiseRejectedResult).reason as ReservationEngineError;
      expect(err.getStatus()).toBe(409);
      expect(err.code).toBe("HOLD_LIMIT_REACHED");
    }
  });

  it("T-33: one NGO firing 8 parallel requests across 8 auto-accept listings gets exactly 5 ACCEPTED and 3x 409 HOLD_LIMIT_REACHED", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_cap5" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_cap5" });
    const donations = await Promise.all(
      Array.from({ length: 8 }, () =>
        seedDonation(donor, { totalQuantity: 50, autoAcceptVerifiedNgos: true })
      )
    );

    const settled = await Promise.allSettled(
      donations.map((donationId) =>
        engine.create({
          donationId,
          recipientOrganizationId: ngo.orgId,
          actorId: ngo.userId,
          idempotencyKey: randomUUID(),
          requestedQuantity: 10,
        })
      )
    );

    const ok = settled.filter((s) => s.status === "fulfilled");
    const blocked = settled.filter((s) => s.status === "rejected");
    expect(ok).toHaveLength(5);
    expect(blocked).toHaveLength(3);
    for (const s of ok) {
      expect(
        (s as PromiseFulfilledResult<Awaited<ReturnType<typeof engine.create>>>).value.reservation.status
      ).toBe("ACCEPTED");
    }
    for (const b of blocked) {
      const err = (b as PromiseRejectedResult).reason as ReservationEngineError;
      expect(err.getStatus()).toBe(409);
      expect(err.code).toBe("HOLD_LIMIT_REACHED");
    }
  });

  it("T-08 & T-10: simultaneous ACCEPT vs CANCEL vs EXPIRE_HOLD causes zero deadlocks and releases allocation at most once", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_t08" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_t08" });

    // Sub-case A: live hold racing ACCEPT vs CANCEL vs EXPIRE_HOLD
    const donationA = await seedDonation(donor, { totalQuantity: 100 });
    const resA = await engine.create({
      donationId: donationA,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 30,
    });

    await Promise.allSettled([
      engine.accept({
        donationId: donationA,
        reservationId: resA.reservation.id,
        donorOrganizationId: donor.orgId,
        actorId: donor.userId,
      }),
      engine.cancel({
        donationId: donationA,
        reservationId: resA.reservation.id,
        actorOrganizationId: ngo.orgId,
        actorId: ngo.userId,
        reason: "NGO cancelled simultaneously",
      }),
      engine.expireHold({
        donationId: donationA,
        reservationId: resA.reservation.id,
      }),
    ]);

    const stateA = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [resA.reservation.id]
    );
    const qtyA = await getDonationQuantities(donationA);
    if (stateA.rows[0]!.status === "ACCEPTED") {
      expect(stateA.rows[0]!.allocation_released).toBe(false);
      expect(qtyA.committed).toBe(30);
    } else {
      expect(stateA.rows[0]!.status).toBe("CANCELLED");
      expect(stateA.rows[0]!.allocation_released).toBe(true);
      expect(qtyA.committed).toBe(0);
    }

    // Sub-case B: lapsed hold racing ACCEPT vs CANCEL vs 3x parallel EXPIRE_HOLD
    const donationB = await seedDonation(donor, { totalQuantity: 100 });
    const resB = await engine.create({
      donationId: donationB,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 40,
    });

    // Move hold_expires_at into the past (simulating unswept expired hold)
    await pool.query(
      `UPDATE reservations SET hold_expires_at = NOW() - interval '10 seconds' WHERE id = $1`,
      [resB.reservation.id]
    );

    const raceB = await Promise.allSettled([
      engine.accept({
        donationId: donationB,
        reservationId: resB.reservation.id,
        donorOrganizationId: donor.orgId,
        actorId: donor.userId,
      }),
      engine.cancel({
        donationId: donationB,
        reservationId: resB.reservation.id,
        actorOrganizationId: ngo.orgId,
        actorId: ngo.userId,
        reason: "Cancel racing expiry",
      }),
      engine.expireHold({ donationId: donationB, reservationId: resB.reservation.id }),
      engine.expireHold({ donationId: donationB, reservationId: resB.reservation.id }),
      engine.expireHold({ donationId: donationB, reservationId: resB.reservation.id }),
    ]);

    // ACCEPT must never succeed on an expired hold
    expect(raceB[0]!.status).toBe("rejected");
    const stateB = await pool.query<{ status: string; allocation_released: boolean }>(
      `SELECT status, allocation_released FROM reservations WHERE id = $1`,
      [resB.reservation.id]
    );
    expect(["CANCELLED", "EXPIRED"]).toContain(stateB.rows[0]!.status);
    expect(stateB.rows[0]!.allocation_released).toBe(true);
    expect((await getDonationQuantities(donationB)).committed).toBe(0);

    // T-10: Repeating expireHold after release is a strict idempotent no-op
    const outboxBefore = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM notification_outbox`
    );
    const repeat = await engine.expireHold({
      donationId: donationB,
      reservationId: resB.reservation.id,
    });
    expect(repeat.expired).toBe(false);
    expect(repeat.released).toBe(false);
    expect((await getDonationQuantities(donationB)).committed).toBe(0);
    const outboxAfter = await pool.query<{ c: number }>(
      `SELECT COUNT(*)::int AS c FROM notification_outbox`
    );
    expect(outboxAfter.rows[0]!.c).toBe(outboxBefore.rows[0]!.c);
  });

  it("T-09, T-28 & T-29: enforces expired listing synchronously, blocks expired-hold accept, and uses statement_timestamp() after lock wait", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_exp" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_exp" });

    // T-09: Listing 1 second past collection_deadline (no worker running) -> 409 LISTING_EXPIRED
    const expiredDonation = await seedDonation(donor, {
      totalQuantity: 50,
      collectionDeadlineMsFromNow: -1000,
      foodExpiryMsFromNow: 3_600_000,
    });
    let expErr: unknown;
    try {
      await engine.create({
        donationId: expiredDonation,
        recipientOrganizationId: ngo.orgId,
        actorId: ngo.userId,
        idempotencyKey: randomUUID(),
        requestedQuantity: 10,
      });
    } catch (err) {
      expErr = err;
    }
    expect(expErr).toBeInstanceOf(ReservationEngineError);
    expect((expErr as ReservationEngineError).getStatus()).toBe(409);
    expect((expErr as ReservationEngineError).code).toBe("LISTING_EXPIRED");

    // T-28: Donor accepts after hold_expires_at while worker is stopped -> 409 INVALID_STATE_TRANSITION
    const liveDonation = await seedDonation(donor, { totalQuantity: 50 });
    const holdRes = await engine.create({
      donationId: liveDonation,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 10,
    });
    await pool.query(
      `UPDATE reservations SET hold_expires_at = NOW() - interval '5 seconds' WHERE id = $1`,
      [holdRes.reservation.id]
    );
    let acceptErr: unknown;
    try {
      await engine.accept({
        donationId: liveDonation,
        reservationId: holdRes.reservation.id,
        donorOrganizationId: donor.orgId,
        actorId: donor.userId,
      });
    } catch (err) {
      acceptErr = err;
    }
    expect(acceptErr).toBeInstanceOf(ReservationEngineError);
    expect((acceptErr as ReservationEngineError).getStatus()).toBe(409);
    expect((acceptErr as ReservationEngineError).code).toBe("INVALID_STATE_TRANSITION");

    // T-29: Request waits on a row lock while collection_deadline crosses below the 3-minute minimum window
    const boundaryDonation = await seedDonation(donor, {
      totalQuantity: 50,
      collectionDeadlineMsFromNow: 181_000, // 3m 01s from now — legal at BEGIN, expired after 1.6s lock wait
      foodExpiryMsFromNow: 3_600_000,
    });
    const blocker = await pool.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query(`SELECT id FROM donations WHERE id = $1 FOR UPDATE`, [boundaryDonation]);

      const pendingCreate = engine
        .create({
          donationId: boundaryDonation,
          recipientOrganizationId: ngo.orgId,
          actorId: ngo.userId,
          idempotencyKey: randomUUID(),
          requestedQuantity: 10,
        })
        .catch((e: unknown) => e);

      // Hold the lock for 1.6s (< 3s lock_timeout, > 1.0s remaining margin above 3m cutoff)
      await new Promise((r) => setTimeout(r, 1600));
      await blocker.query("ROLLBACK");

      const result = await pendingCreate;
      expect(result).toBeInstanceOf(ReservationEngineError);
      expect((result as ReservationEngineError).getStatus()).toBe(409);
      expect((result as ReservationEngineError).code).toBe("LISTING_EXPIRED");
    } finally {
      blocker.release();
    }
  });

  it("T-30: maps lock_timeout (55P03) to 503 RESOURCE_BUSY and allows safe retry with the same Idempotency-Key", async () => {
    const donor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_lock" });
    const ngo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_lock" });
    const donationId = await seedDonation(donor, { totalQuantity: 50 });
    const retryKey = randomUUID();

    const blocker = await pool.connect();
    try {
      await blocker.query("BEGIN");
      await blocker.query(`SELECT id FROM donations WHERE id = $1 FOR UPDATE`, [donationId]);

      let busyErr: unknown;
      try {
        await engine.create({
          donationId,
          recipientOrganizationId: ngo.orgId,
          actorId: ngo.userId,
          idempotencyKey: retryKey,
          requestedQuantity: 15,
        });
      } catch (err) {
        busyErr = err;
      }

      expect(busyErr).toBeInstanceOf(ReservationEngineError);
      expect((busyErr as ReservationEngineError).getStatus()).toBe(503);
      expect((busyErr as ReservationEngineError).code).toBe("RESOURCE_BUSY");
      expect((busyErr as ReservationEngineError).retryAfterSeconds).toBe(1);

      await blocker.query("ROLLBACK");
    } finally {
      blocker.release();
    }

    // Retrying with the exact same Idempotency-Key succeeds cleanly
    const retryResult = await engine.create({
      donationId,
      recipientOrganizationId: ngo.orgId,
      actorId: ngo.userId,
      idempotencyKey: retryKey,
      requestedQuantity: 15,
    });
    expect(retryResult.status).toBe(201);
    expect(retryResult.replayed).toBe(false);
    expect((await getDonationQuantities(donationId)).committed).toBe(15);
  });

  it("T-02, T-25 & T-27: enforces current org approval/expiry and forbids cancel after donor handover confirmation", async () => {
    const approvedDonor = await seedUserAndOrg({ type: "FOOD_DONOR", label: "donor_ok" });
    const expiredDonor = await seedUserAndOrg({
      type: "FOOD_DONOR",
      label: "donor_expired",
      verificationExpiresAt: new Date(Date.now() - 60_000),
    });
    const unverifiedNgo = await seedUserAndOrg({
      type: "RECIPIENT_NGO",
      label: "ngo_pending",
      verificationStatus: "UNDER_REVIEW",
    });
    const approvedNgo = await seedUserAndOrg({ type: "RECIPIENT_NGO", label: "ngo_ok" });

    const okDonation = await seedDonation(approvedDonor, { totalQuantity: 50 });
    const expiredDonorDonation = await seedDonation(expiredDonor, { totalQuantity: 50 });

    // T-02: Unverified NGO rejected with 403 ORG_NOT_VERIFIED
    await expect(
      engine.create({
        donationId: okDonation,
        recipientOrganizationId: unverifiedNgo.orgId,
        actorId: unverifiedNgo.userId,
        idempotencyKey: randomUUID(),
        requestedQuantity: 10,
      })
    ).rejects.toMatchObject({ code: "ORG_NOT_VERIFIED" });

    // T-27: Expired donor rejected with 409 INVALID_STATE_TRANSITION
    await expect(
      engine.create({
        donationId: expiredDonorDonation,
        recipientOrganizationId: approvedNgo.orgId,
        actorId: approvedNgo.userId,
        idempotencyKey: randomUUID(),
        requestedQuantity: 10,
      })
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });

    // T-25: Cancel after donor_confirmed_handover_at is set -> 409 INVALID_STATE_TRANSITION
    const created = await engine.create({
      donationId: okDonation,
      recipientOrganizationId: approvedNgo.orgId,
      actorId: approvedNgo.userId,
      idempotencyKey: randomUUID(),
      requestedQuantity: 20,
    });
    await engine.accept({
      donationId: okDonation,
      reservationId: created.reservation.id,
      donorOrganizationId: approvedDonor.orgId,
      actorId: approvedDonor.userId,
    });
    await pool.query(
      `UPDATE reservations SET donor_confirmed_handover_at = NOW(), donor_reported_quantity = 20 WHERE id = $1`,
      [created.reservation.id]
    );

    await expect(
      engine.cancel({
        donationId: okDonation,
        reservationId: created.reservation.id,
        actorOrganizationId: approvedNgo.orgId,
        actorId: approvedNgo.userId,
        reason: "Trying to cancel after taking food",
      })
    ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    expect((await getDonationQuantities(okDonation)).committed).toBe(20);
  });
});
