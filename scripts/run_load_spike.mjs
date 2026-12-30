#!/usr/bin/env node
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertLocalDatabaseUrl } from "./db-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const testDbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
assertLocalDatabaseUrl(testDbUrl, "Load/spike test runner");

const apiPort = Number(process.env.LOAD_API_PORT ?? 4105);
const apiBaseUrl = `http://127.0.0.1:${apiPort}`;
const jwtAccessSecret =
  process.env.JWT_ACCESS_SECRET ||
  "load-test-access-secret-not-for-production-00000000000000000000";

function signLocalJwt(userId, email) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      role: "USER",
      email,
      iat: nowSec,
      exp: nowSec + 900,
    })
  ).toString("base64url");
  const sig = createHmac("sha256", jwtAccessSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

function summarize(latenciesMs, statuses, elapsedMs) {
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const statusCounts = {};
  for (const s of statuses) {
    statusCounts[s] = (statusCounts[s] ?? 0) + 1;
  }
  return {
    totalRequests: latenciesMs.length,
    elapsedMs: Math.round(elapsedMs),
    rps: Number(((latenciesMs.length / Math.max(elapsedMs, 1)) * 1000).toFixed(1)),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Number(sorted[sorted.length - 1].toFixed(1)) : 0,
    statusCounts,
  };
}

async function waitForReady(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for API at ${url}`);
}

function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
    }
  }
}

async function seedLoadDataset(pool) {
  await pool.query(`
    TRUNCATE TABLE
      notification_outbox, notifications, push_subscriptions,
      collection_tokens, idempotency_keys, reservations,
      donation_images, donations, verification_documents,
      organization_locations, organization_members, organizations,
      auth_tokens, user_profiles
    RESTART IDENTITY CASCADE
  `);
  // Note: audit_logs and collection_events are append-only; truncate is allowed on test DB
  await pool.query(`TRUNCATE TABLE collection_events, audit_logs RESTART IDENTITY CASCADE`);

  const donorUser = await pool.query(
    `INSERT INTO user_profiles (auth_subject_id, email, full_name, email_verified_at)
     VALUES ('load_donor', 'donor@load.test', 'Load Donor', NOW()) RETURNING id`
  );
  const donorOrg = await pool.query(
    `INSERT INTO organizations (type, legal_name, display_name, pfa_license_number, contact_phone, contact_email, verification_status, verified_at, verification_expires_at)
     VALUES ('FOOD_DONOR', 'Load Kitchen Legal', 'Load Kitchen', 'PFA-LOAD-1', '+923001112233', 'donor@load.test', 'APPROVED', NOW(), NOW() + interval '180 days')
     RETURNING id`
  );
  await pool.query(
    `INSERT INTO organization_members (organization_id, user_id, org_role, member_status) VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
    [donorOrg.rows[0].id, donorUser.rows[0].id]
  );
  const donorLoc = await pool.query(
    `INSERT INTO organization_locations (organization_id, city, area_public_label, exact_address, location, public_location)
     VALUES ($1, 'Lahore', 'Gulberg III', 'Plot 99 Load Rd', ST_SetSRID(ST_MakePoint(74.351, 31.515), 4326), ST_SetSRID(ST_MakePoint(74.352, 31.516), 4326))
     RETURNING id`,
    [donorOrg.rows[0].id]
  );

  const donationIds = [];
  for (let i = 1; i <= 5; i++) {
    const d = await pool.query(
      `INSERT INTO donations (
         donor_organization_id, pickup_location_id, created_by, category_id, title,
         total_quantity, quantity_unit, storage_condition, packaging_condition,
         prepared_at, food_expiry_at, collection_deadline, donor_safety_attested_at, status, published_at
       )
       VALUES (
         $1, $2, $3, 'COOKED_MEALS', $4, 100.000, 'portion',
         'HOT_HELD_ABOVE_60C', 'Sealed trays', NOW() - interval '30 minutes',
         NOW() + interval '6 hours', NOW() + interval '3 hours', NOW(), 'PUBLISHED', NOW()
       )
       RETURNING id`,
      [donorOrg.rows[0].id, donorLoc.rows[0].id, donorUser.rows[0].id, `Load Spike Listing #${i}`]
    );
    donationIds.push(d.rows[0].id);
  }

  const ngoTokens = [];
  for (let i = 1; i <= 25; i++) {
    const u = await pool.query(
      `INSERT INTO user_profiles (auth_subject_id, email, full_name, email_verified_at)
       VALUES ($1, $2, $3, NOW()) RETURNING id`,
      [`load_ngo_${i}`, `ngo${i}@load.test`, `Load NGO User ${i}`]
    );
    const o = await pool.query(
      `INSERT INTO organizations (type, legal_name, display_name, pfa_license_number, pcc_registration_number, contact_phone, contact_email, verification_status, verified_at, verification_expires_at)
       VALUES ('RECIPIENT_NGO', $1, $1, $2, $3, '+923009998877', $4, 'APPROVED', NOW(), NOW() + interval '180 days')
       RETURNING id`,
      [`Load NGO ${i}`, `PFA-N-${i}`, `PCC-N-${i}`, `ngo${i}@load.test`]
    );
    await pool.query(
      `INSERT INTO organization_members (organization_id, user_id, org_role, member_status) VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
      [o.rows[0].id, u.rows[0].id]
    );
    ngoTokens.push(signLocalJwt(u.rows[0].id, `ngo${i}@load.test`));
  }

  return { donationIds, ngoTokens };
}

async function main() {
  const apiEntry = path.join(root, "apps", "api", "dist", "main.js");
  if (!fs.existsSync(apiEntry)) {
    throw new Error("apps/api/dist/main.js not found — run `pnpm run build` first.");
  }

  const pool = new pg.Pool({ connectionString: testDbUrl, max: 10 });
  const { donationIds, ngoTokens } = await seedLoadDataset(pool);

  const apiChild = spawn(process.execPath, [apiEntry], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    env: {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: testDbUrl,
      PORT: String(apiPort),
      AUTH_PROVIDER: "local_jwt",
      JWT_ACCESS_SECRET: jwtAccessSecret,
      JWT_REFRESH_SECRET:
        process.env.JWT_REFRESH_SECRET ||
        "load-test-refresh-secret-not-for-production-0000000000000000000",
      COLLECTION_TOKEN_HMAC_SECRET:
        process.env.COLLECTION_TOKEN_HMAC_SECRET ||
        "load-test-hmac-secret-not-for-production-000000000000000000000",
      AI_ASSISTANT_ENABLED: "false",
    },
  });
  apiChild.stderr.on("data", (d) => process.stderr.write(`[api] ${d}`));

  try {
    await waitForReady(`${apiBaseUrl}/api/v1/health/ready`);

    // 1. Spike on GET /api/v1/donations/nearby (6 waves x 25 concurrent NGOs = 150 requests)
    const nearbyLat = [];
    const nearbyStatuses = [];
    const nearbyStart = performance.now();
    for (let wave = 0; wave < 6; wave++) {
      await Promise.all(
        ngoTokens.map(async (token) => {
          const t0 = performance.now();
          const res = await fetch(
            `${apiBaseUrl}/api/v1/donations/nearby?lat=31.5204&lng=74.3587&radiusMeters=15000&sort=nearest&pageSize=20`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          await res.text();
          nearbyLat.push(performance.now() - t0);
          nearbyStatuses.push(res.status);
        })
      );
    }
    const nearbySummary = summarize(nearbyLat, nearbyStatuses, performance.now() - nearbyStart);

    // 2. Contention spike on POST /api/v1/donations/:id/reservations (5 waves x 25 concurrent NGOs = 125 requests)
    const resLat = [];
    const resStatuses = [];
    const resStart = performance.now();
    for (let wave = 0; wave < 5; wave++) {
      await Promise.all(
        ngoTokens.map(async (token, idx) => {
          const donationId = donationIds[(idx + wave) % donationIds.length];
          const qty = 10 + ((idx + wave) % 11); // 10..20 portions
          const t0 = performance.now();
          const res = await fetch(`${apiBaseUrl}/api/v1/donations/${donationId}/reservations`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
              "Idempotency-Key": randomUUID(),
            },
            body: JSON.stringify({ requestedQuantity: qty }),
          });
          await res.text();
          resLat.push(performance.now() - t0);
          resStatuses.push(res.status);
        })
      );
    }
    const reserveSummary = summarize(resLat, resStatuses, performance.now() - resStart);

    // 3. Verify PostgreSQL accounting & hold-limit invariants directly after spike
    const invCheck = await pool.query(`
      SELECT d.id,
             d.total_quantity::numeric AS total_qty,
             d.committed_quantity::numeric AS committed_qty,
             d.collected_quantity::numeric AS collected_qty,
             COALESCE(SUM(r.requested_quantity) FILTER (WHERE r.allocation_released = false), 0)::numeric AS sum_active_res,
             COUNT(r.id) FILTER (WHERE r.allocation_released = false)::int AS active_res_count
      FROM donations d
      LEFT JOIN reservations r ON r.donation_id = d.id
      GROUP BY d.id
      ORDER BY d.title ASC
    `);

    const maxHoldsRes = await pool.query(`
      SELECT COALESCE(MAX(cnt), 0)::int AS max_pending_holds_per_ngo
      FROM (
        SELECT recipient_organization_id, COUNT(*)::int AS cnt
        FROM reservations
        WHERE status = 'REQUESTED'
        GROUP BY recipient_organization_id
      ) s
    `);

    let invariantViolations = 0;
    for (const row of invCheck.rows) {
      const total = Number(row.total_qty);
      const committed = Number(row.committed_qty);
      const collected = Number(row.collected_qty);
      const sumRes = Number(row.sum_active_res);
      if (collected < 0 || collected > committed || committed > total || committed !== sumRes) {
        invariantViolations += 1;
      }
    }
    const maxPendingHolds = maxHoldsRes.rows[0].max_pending_holds_per_ngo;
    if (maxPendingHolds > 3) {
      invariantViolations += 1;
    }

    const unexpectedErrors =
      (nearbySummary.statusCounts[500] ?? 0) +
      (reserveSummary.statusCounts[500] ?? 0) +
      (nearbySummary.statusCounts[401] ?? 0) +
      (reserveSummary.statusCounts[401] ?? 0);

    const report = {
      timestampUtc: new Date().toISOString(),
      nearbyDiscoverySpike: nearbySummary,
      reservationContentionSpike: reserveSummary,
      postSpikeInvariants: {
        listingsAudited: invCheck.rows.length,
        maxPendingHoldsPerNgo: maxPendingHolds,
        invariantViolations,
        unexpected500s:
          (nearbySummary.statusCounts[500] ?? 0) + (reserveSummary.statusCounts[500] ?? 0),
        unexpected401s:
          (nearbySummary.statusCounts[401] ?? 0) + (reserveSummary.statusCounts[401] ?? 0),
        listings: invCheck.rows.map((r) => ({
          committed: Number(r.committed_qty),
          total: Number(r.total_qty),
          activeReservations: r.active_res_count,
        })),
      },
    };

    console.log(JSON.stringify(report, null, 2));

    if (
      invariantViolations > 0 ||
      unexpectedErrors > 0 ||
      (nearbySummary.statusCounts[200] ?? 0) < 150 ||
      (reserveSummary.statusCounts[201] ?? 0) === 0
    ) {
      process.exitCode = 1;
    }
  } finally {
    killTree(apiChild);
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`[load] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
