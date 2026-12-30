#!/usr/bin/env node
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { assertLocalDatabaseUrl } from "../../scripts/db-guard.mjs";

const REQUIRED_TABLES = [
  "audit_logs",
  "auth_tokens",
  "collection_events",
  "collection_tokens",
  "donation_images",
  "donations",
  "food_categories",
  "idempotency_keys",
  "notification_outbox",
  "notifications",
  "organization_locations",
  "organization_members",
  "organizations",
  "push_subscriptions",
  "reservations",
  "user_profiles",
  "verification_documents",
];

function resolvePgTool(toolName) {
  const exe = process.platform === "win32" ? `${toolName}.exe` : toolName;
  const candidates = [];
  if (process.env.PG_BIN) {
    candidates.push(path.join(process.env.PG_BIN, exe));
  }
  if (process.platform === "win32") {
    candidates.push(path.join("C:\\Program Files\\PostgreSQL\\16\\bin", exe));
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return exe;
}

function buildDbUrlWithDatabase(sourceUrl, targetDbName) {
  const parsed = new URL(sourceUrl);
  parsed.pathname = `/${targetDbName}`;
  return parsed.toString();
}

function runTool(binary, args, envExtra = {}) {
  const res = spawnSync(binary, args, {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...envExtra },
    encoding: "utf8",
  });
  if (res.status !== 0) {
    throw new Error(
      `${path.basename(binary)} failed (exit ${res.status}):\n${res.stderr || res.stdout}`
    );
  }
  return res.stdout;
}

async function fetchRowCounts(pool) {
  const counts = {};
  for (const tbl of REQUIRED_TABLES) {
    const r = await pool.query(`SELECT COUNT(*)::int AS c FROM "${tbl}"`);
    counts[tbl] = r.rows[0].c;
  }
  return counts;
}

async function main() {
  const sourceUrl = process.env.DATABASE_URL || process.env.TEST_DATABASE_URL;
  assertLocalDatabaseUrl(sourceUrl, "Backup/Restore Drill");

  const pgDump = resolvePgTool("pg_dump");
  const pgRestore = resolvePgTool("pg_restore");
  const drillDbName = "foodloop_restore_drill";
  const adminUrl = buildDbUrlWithDatabase(sourceUrl, "postgres");
  const drillUrl = buildDbUrlWithDatabase(sourceUrl, drillDbName);
  const dumpFile = path.join(os.tmpdir(), `foodloop_drill_${Date.now()}.dump`);

  const sourcePool = new pg.Pool({ connectionString: sourceUrl, max: 4 });
  const adminPool = new pg.Pool({ connectionString: adminUrl, max: 2 });
  let drillPool = null;

  try {
    const sourceCounts = await fetchRowCounts(sourcePool);

    // 1. Capture custom-format dump via matching PostgreSQL 16 pg_dump
    runTool(pgDump, ["--format=custom", "--no-owner", "--no-privileges", "--file", dumpFile, sourceUrl]);
    const dumpBytes = fs.readFileSync(dumpFile);
    const dumpSha256 = createHash("sha256").update(dumpBytes).digest("hex");

    // 2. Create clean temporary target DB
    await adminPool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [drillDbName]
    );
    await adminPool.query(`DROP DATABASE IF EXISTS "${drillDbName}"`);
    await adminPool.query(`CREATE DATABASE "${drillDbName}"`);

    // 3. Restore into clean temporary DB
    runTool(pgRestore, [
      "--no-owner",
      "--no-privileges",
      "--dbname",
      drillUrl,
      dumpFile,
    ]);

    // 4. Verify schema, PostGIS SRID 4326, GiST index, CHECK constraints, append-only triggers & row parity
    drillPool = new pg.Pool({ connectionString: drillUrl, max: 4 });

    const tablesRes = await drillPool.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const tableSet = new Set(tablesRes.rows.map((r) => r.table_name));
    const missingTables = REQUIRED_TABLES.filter((t) => !tableSet.has(t));
    if (missingTables.length > 0) {
      throw new Error(`Restored DB missing tables: ${missingTables.join(", ")}`);
    }

    const sridRes = await drillPool.query(
      `SELECT f_geometry_column, srid FROM geometry_columns
       WHERE f_table_name = 'organization_locations' ORDER BY f_geometry_column`
    );
    const srid4326Cols = sridRes.rows.filter((r) => Number(r.srid) === 4326).map((r) => r.f_geometry_column);
    if (!srid4326Cols.includes("location") || !srid4326Cols.includes("public_location")) {
      throw new Error(`PostGIS SRID 4326 verification failed: ${JSON.stringify(sridRes.rows)}`);
    }

    const idxRes = await drillPool.query(
      `SELECT indexname FROM pg_indexes WHERE indexname = 'org_locations_public_geog_idx'`
    );
    if (idxRes.rows.length !== 1) {
      throw new Error("Missing org_locations_public_geog_idx in restored database.");
    }

    const checkRes = await drillPool.query(
      `SELECT conname FROM pg_constraint
       WHERE contype = 'c' AND conname IN ('donations_collected_lte_committed', 'donations_committed_lte_total')`
    );
    if (checkRes.rows.length < 2) {
      throw new Error(`Missing inventory CHECK constraints: ${JSON.stringify(checkRes.rows)}`);
    }

    const trigRes = await drillPool.query(
      `SELECT tgname FROM pg_trigger
       WHERE NOT tgisinternal AND tgname IN ('audit_logs_no_update_delete', 'collection_events_no_update_delete')`
    );
    if (trigRes.rows.length < 2) {
      // Fallback check by trigger function name `foodloop_prevent_mutation`
      const fnTrig = await drillPool.query(
        `SELECT t.tgname, c.relname
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_proc p ON p.oid = t.tgfoid
         WHERE NOT t.tgisinternal AND p.proname = 'foodloop_prevent_mutation'`
      );
      if (fnTrig.rows.length < 2) {
        throw new Error(`Missing append-only triggers in restored DB: ${JSON.stringify(fnTrig.rows)}`);
      }
    }

    const restoredCounts = await fetchRowCounts(drillPool);
    const mismatches = [];
    for (const tbl of REQUIRED_TABLES) {
      if (sourceCounts[tbl] !== restoredCounts[tbl]) {
        mismatches.push({ table: tbl, source: sourceCounts[tbl], restored: restoredCounts[tbl] });
      }
    }
    if (mismatches.length > 0) {
      throw new Error(`Row count parity mismatch: ${JSON.stringify(mismatches)}`);
    }

    const summary = {
      status: "PASS",
      pgDumpBinary: pgDump,
      pgRestoreBinary: pgRestore,
      dumpSizeBytes: dumpBytes.length,
      dumpSha256,
      verifiedTables: REQUIRED_TABLES.length,
      srid4326Columns: srid4326Cols,
      publicGistIndexPresent: true,
      inventoryChecksPresent: checkRes.rows.length,
      appendOnlyTriggersVerified: true,
      rowParityMatches: REQUIRED_TABLES.length,
      totalRowsRestored: Object.values(restoredCounts).reduce((a, b) => a + b, 0),
      sourceRowCounts: restoredCounts,
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (drillPool) {
      await drillPool.end().catch(() => {});
    }
    try {
      await adminPool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [drillDbName]
      );
      await adminPool.query(`DROP DATABASE IF EXISTS "${drillDbName}"`);
    } catch {
      // ignore cleanup error
    }
    await adminPool.end().catch(() => {});
    await sourcePool.end().catch(() => {});
    if (fs.existsSync(dumpFile)) {
      fs.unlinkSync(dumpFile);
    }
  }
}

main().catch((err) => {
  console.error(`[restore-drill] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
