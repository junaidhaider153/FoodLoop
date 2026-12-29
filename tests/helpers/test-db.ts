import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { assertLocalDatabaseUrl as assertLocalUrlRaw } from "../../scripts/db-guard.mjs";

const { Pool } = pg;

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function assertLocalDatabaseUrl(urlString: string | undefined, label = "TEST_DATABASE_URL"): URL {
  return assertLocalUrlRaw(urlString, label) as URL;
}

export function getTestDatabaseUrl(): string {
  const url =
    process.env.TEST_DATABASE_URL ??
    "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop_test";
  assertLocalDatabaseUrl(url, "TEST_DATABASE_URL");
  return url;
}

export function createTestPool(max = 60): pg.Pool {
  const connectionString = getTestDatabaseUrl();
  return new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 10_000,
  });
}

/**
 * Ensures the local test database has PostGIS, all Drizzle migrations,
 * SRID 4326 + functional GiST indexes + append-only triggers, and Punjab categories seeded.
 * Safe to call repeatedly.
 */
export async function ensureTestDatabaseSchema(pool: pg.Pool): Promise<void> {
  // Double-check local guard before running any DDL
  getTestDatabaseUrl();

  const initSqlPath = path.join(ROOT_DIR, "database/sql/001_postgis_and_invariants.sql");
  const seedSqlPath = path.join(ROOT_DIR, "database/sql/002_seed_synthetic_punjab.sql");
  const migrationsFolder = path.join(ROOT_DIR, "database/migrations");

  const initSql = fs.readFileSync(initSqlPath, "utf8");
  const seedSql = fs.readFileSync(seedSqlPath, "utf8");

  await pool.query(initSql);
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder });
  await pool.query(initSql);
  await pool.query(seedSql);
}

/**
 * Truncates all mutable domain tables between test cases while preserving `food_categories`.
 */
export async function resetTestDatabase(pool: pg.Pool): Promise<void> {
  getTestDatabaseUrl();
  await pool.query(`
    TRUNCATE TABLE
      audit_logs,
      notification_outbox,
      notifications,
      push_subscriptions,
      collection_events,
      collection_tokens,
      idempotency_keys,
      reservations,
      donation_images,
      donations,
      verification_documents,
      auth_tokens,
      organization_locations,
      organization_members,
      organizations,
      user_profiles
    RESTART IDENTITY CASCADE;
  `);
}
