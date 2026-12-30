#!/usr/bin/env node
import "dotenv/config";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

/**
 * Operator account-erasure / anonymization routine (T3.8, T-37, TDD §7, ADR-028).
 * Replaces PII on `user_profiles`, clears password hash, revokes sessions/tokens/push/notifications/unsent outbox,
 * clears collector PII on closed reservations, and preserves immutable `audit_logs`, `collection_events`,
 * and `COMPLETED` rescued-food totals intact.
 */
export async function eraseUserAccount(pool, params) {
  const { userId, email, reason = "Operator-executed account erasure request (ADR-028)" } = params;
  if (!userId && !email) {
    throw new Error("Provide either userId or email to erase.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const lookup = userId
      ? await client.query(
          `SELECT id, email, account_status FROM user_profiles WHERE id = $1 FOR UPDATE`,
          [userId]
        )
      : await client.query(
          `SELECT id, email, account_status FROM user_profiles WHERE LOWER(email) = LOWER($1) FOR UPDATE`,
          [email]
        );

    const user = lookup.rows[0];
    if (!user) {
      throw new Error("User profile not found.");
    }

    const shortId = String(user.id).replace(/-/g, "").slice(0, 12);
    const anonymizedEmail = `erased+${shortId}@erased.foodloop.invalid`;
    const anonymizedSubject = `erased_${user.id}`;

    // 1. Anonymize user_profiles PII & deactivate account
    await client.query(
      `UPDATE user_profiles
       SET auth_subject_id = $2,
           email = $3,
           password_hash = NULL,
           full_name = 'Erased User',
           phone = NULL,
           email_verified_at = NULL,
           account_status = 'DEACTIVATED',
           updated_at = NOW()
       WHERE id = $1`,
      [user.id, anonymizedSubject, anonymizedEmail]
    );

    // 2. Delete all auth tokens, push subscriptions, notifications, and unsent outbox rows
    const delTokens = await client.query(`DELETE FROM auth_tokens WHERE user_id = $1`, [user.id]);
    const delPush = await client.query(`DELETE FROM push_subscriptions WHERE user_id = $1`, [user.id]);
    const delNotif = await client.query(`DELETE FROM notifications WHERE user_id = $1`, [user.id]);
    const delOutbox = await client.query(
      `DELETE FROM notification_outbox
       WHERE recipient_user_id = $1
         AND status IN ('PENDING', 'FAILED_RETRY')`,
      [user.id]
    );

    // 3. Revoke active organization memberships
    await client.query(
      `UPDATE organization_members
       SET member_status = 'REVOKED', updated_at = NOW()
       WHERE user_id = $1`,
      [user.id]
    );

    // 4. Clear collector PII on closed reservations linked to this user or their organizations (TDD §7)
    const clearedRes = await client.query(
      `UPDATE reservations r
       SET collector_name = NULL,
           collector_phone = NULL,
           updated_at = NOW()
       WHERE r.status IN ('COMPLETED', 'CANCELLED', 'DECLINED', 'EXPIRED')
         AND (
           r.requested_by = $1
           OR r.recipient_organization_id IN (
             SELECT organization_id FROM organization_members WHERE user_id = $1
           )
         )
         AND (r.collector_name IS NOT NULL OR r.collector_phone IS NOT NULL)`,
      [user.id]
    );

    // 5. Append PII-free immutable audit record
    await client.query(
      `INSERT INTO audit_logs (
         actor_id, organization_id, action, entity_type, entity_id, correlation_id, reason, after_summary
       )
       VALUES (
         NULL, NULL, 'USER_ACCOUNT_ERASED', 'user_profile', $1, $2, $3, $4::jsonb
       )`,
      [
        user.id,
        randomUUID(),
        reason,
        JSON.stringify({
          anonymized: true,
          accountStatus: "DEACTIVATED",
          revokedAuthTokens: delTokens.rowCount ?? 0,
          removedPushSubscriptions: delPush.rowCount ?? 0,
          removedNotifications: delNotif.rowCount ?? 0,
          removedUnsentOutbox: delOutbox.rowCount ?? 0,
          clearedClosedReservations: clearedRes.rowCount ?? 0,
        }),
      ]
    );

    await client.query("COMMIT");

    return {
      userId: user.id,
      anonymizedEmail,
      revokedAuthTokens: delTokens.rowCount ?? 0,
      removedPushSubscriptions: delPush.rowCount ?? 0,
      removedNotifications: delNotif.rowCount ?? 0,
      removedUnsentOutbox: delOutbox.rowCount ?? 0,
      clearedClosedReservations: clearedRes.rowCount ?? 0,
    };
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  } finally {
    client.release();
  }
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--email" && argv[i + 1]) out.email = argv[++i];
    else if (arg === "--user-id" && argv[i + 1]) out.userId = argv[++i];
    else if (arg === "--reason" && argv[i + 1]) out.reason = argv[++i];
  }
  return out;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const args = parseCliArgs(process.argv.slice(2));
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL must be set.");
    process.exit(1);
  }
  if (!args.email && !args.userId) {
    console.error(
      "Usage: pnpm admin:erase-user -- --email user@example.com [--reason 'Account deletion request']"
    );
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: dbUrl, max: 2 });
  eraseUserAccount(pool, args)
    .then((result) => {
      console.log("User erased cleanly (audit & collection totals preserved):", JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      console.error("Erasure failed:", err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
