#!/usr/bin/env node
/**
 * Initializes PostgreSQL with PostGIS extensions, functional spatial indexes,
 * append-only audit triggers, and synthetic Punjab food categories.
 * Run after `pnpm db:migrate` (or safely standalone during CI / Day-0 bootstrap).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { assertLocalDatabaseUrl } from "./db-guard.mjs";

const { Client } = pg;
const url = process.env.DATABASE_URL ?? "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop";

async function main() {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const sqlFiles = [
      "database/sql/001_postgis_and_invariants.sql",
      "database/sql/002_seed_synthetic_punjab.sql",
    ];
    for (const rel of sqlFiles) {
      const full = path.join(process.cwd(), rel);
      const sql = fs.readFileSync(full, "utf8");
      if (rel.includes("002_seed")) {
        assertLocalDatabaseUrl(url, "DATABASE_URL (synthetic seed)");
        const res = await client.query(
          "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='food_categories'"
        );
        if (res.rowCount === 0) {
          console.log(`[init_db] Skipping ${rel} (tables not migrated yet — run pnpm db:migrate first).`);
          continue;
        }
      }
      await client.query(sql);
      console.log(`[init_db] Applied ${rel}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[init_db] Failed:", err);
  process.exit(1);
});
