#!/usr/bin/env node
/**
 * Creates the first FoodLoop ADMIN account on any database (including an empty DB).
 * There is intentionally NO public HTTP route to create or elevate an admin (TDD §11, T1.1).
 *
 * Interactive usage:
 *   pnpm admin:create
 *
 * Non-interactive usage (e.g., CI / tests; pass password via ADMIN_PASSWORD env var):
 *   ADMIN_PASSWORD="..." node scripts/admin-create.mjs --email admin@foodloop.local --name "Platform Admin"
 */
import "dotenv/config";
import { argon2Sync, randomBytes, randomUUID } from "node:crypto";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import pg from "pg";

const { Client } = pg;

function hashPasswordArgon2id(password) {
  const memory = 65536;
  const passes = 3;
  const parallelism = 1;
  const salt = randomBytes(16);
  const derived = argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: 32,
  });
  const saltB64 = salt.toString("base64").replace(/=+$/, "");
  const hashB64 = derived.toString("base64").replace(/=+$/, "");
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${saltB64}$${hashB64}`;
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function promptMissing() {
  let email = parseArg("--email")?.trim().toLowerCase();
  let fullName = parseArg("--name")?.trim();
  let password = process.env.ADMIN_PASSWORD;

  if (!email || !fullName || !password) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!email) {
        email = (await rl.question("Admin email: ")).trim().toLowerCase();
      }
      if (!fullName) {
        fullName = (await rl.question("Admin full name: ")).trim();
      }
      if (!password) {
        password = await rl.question("Admin password (min 10 chars): ");
      }
    } finally {
      rl.close();
    }
  }

  if (!email || !email.includes("@")) {
    throw new Error("A valid admin email is required.");
  }
  if (!fullName || fullName.length < 2) {
    throw new Error("Admin full name must be at least 2 characters.");
  }
  if (!password || password.length < 10) {
    throw new Error("Admin password must be at least 10 characters.");
  }

  return { email, fullName, password };
}

async function main() {
  const { email, fullName, password } = await promptMissing();
  const connectionString =
    process.env.DATABASE_URL ?? "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop";
  const passwordHash = hashPasswordArgon2id(password);
  const correlationId = `cli_${randomUUID().replace(/-/g, "")}`;

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query(
      `SELECT id, system_role FROM user_profiles WHERE email = $1 FOR UPDATE`,
      [email]
    );

    let userId;
    let action;
    if (existing.rowCount > 0) {
      userId = existing.rows[0].id;
      action = "ADMIN_PROMOTED_CLI";
      await client.query(
        `UPDATE user_profiles
         SET full_name = $2,
             password_hash = $3,
             system_role = 'ADMIN',
             account_status = 'ACTIVE',
             email_verified_at = COALESCE(email_verified_at, NOW()),
             updated_at = NOW()
         WHERE id = $1`,
        [userId, fullName, passwordHash]
      );
    } else {
      action = "ADMIN_CREATED_CLI";
      const inserted = await client.query(
        `INSERT INTO user_profiles (
           auth_subject_id, email, password_hash, full_name,
           preferred_locale, system_role, account_status, email_verified_at
         )
         VALUES ($1, $2, $3, $4, 'en', 'ADMIN', 'ACTIVE', NOW())
         RETURNING id`,
        [`local:${randomUUID()}`, email, passwordHash, fullName]
      );
      userId = inserted.rows[0].id;
    }

    await client.query(
      `INSERT INTO audit_logs (
         actor_id, action, entity_type, entity_id, correlation_id, after_summary
       )
       VALUES ($1, $2, 'user_profile', $1, $3, $4::jsonb)`,
      [userId, action, correlationId, JSON.stringify({ email, systemRole: "ADMIN" })]
    );

    await client.query("COMMIT");
    console.log(`[admin:create] ${action} succeeded for ${email} (id=${userId})`);
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[admin:create] Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
