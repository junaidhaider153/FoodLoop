import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { SignJWT, jwtVerify } from "jose";
import type pg from "pg";
import type {
  OrgMemberRole,
  OrganizationType,
  SystemRole,
  VerificationStatus,
} from "@foodloop/contracts";
import { AppException } from "../../common/app-exception.js";
import { getJwtAccessSecret, getWebOrigin } from "../../common/config.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import { EMAIL_PROVIDER, type EmailProvider } from "../email/email-provider.interface.js";
import type {
  AuthProvider,
  AuthSessionResult,
  AuthenticatedUser,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  UserOrgMembership,
  VerifiedAccessToken,
} from "./auth-provider.interface.js";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from "./password-hash.js";

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes (TDD §7)
const REFRESH_TOKEN_TTL_DAYS = 30; // 30 days (TDD §7)
const EMAIL_VERIFY_TTL_HOURS = 24;
const PASSWORD_RESET_TTL_HOURS = 1;

// Precomputed dummy hash so missing-user login still runs Argon2id work
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

interface RawUserRow {
  id: string;
  email: string;
  password_hash: string | null;
  full_name: string;
  phone: string | null;
  preferred_locale: string;
  system_role: SystemRole;
  account_status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
  email_verified_at: Date | string | null;
}

interface RawMembershipRow {
  organization_id: string;
  organization_type: OrganizationType;
  display_name: string;
  org_role: OrgMemberRole;
  verification_status: VerificationStatus;
  verification_expires_at: Date | string | null;
  now_ts: Date | string;
}

interface RawAuthTokenRow {
  id: string;
  user_id: string;
  purpose: string;
  expires_at: Date | string;
  used_at: Date | string | null;
  revoked_at: Date | string | null;
  now_ts: Date | string;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class LocalJwtAuthProvider implements AuthProvider {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly auditService: AuditService,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider
  ) {}

  private getAccessKey(): Uint8Array {
    return new TextEncoder().encode(getJwtAccessSecret());
  }

  private async signAccessToken(user: AuthenticatedUser): Promise<string> {
    return new SignJWT({
      role: user.systemRole,
      email: user.email,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
      .sign(this.getAccessKey());
  }

  async verifyAccessToken(accessToken: string): Promise<VerifiedAccessToken> {
    try {
      const { payload } = await jwtVerify(accessToken, this.getAccessKey(), {
        algorithms: ["HS256"],
      });
      if (!payload.sub || typeof payload.role !== "string") {
        throw new AppException(401, "UNAUTHORIZED", "Invalid access token claims.");
      }
      return {
        userId: payload.sub,
        systemRole: payload.role as SystemRole,
      };
    } catch (err) {
      if (err instanceof AppException) throw err;
      throw new AppException(401, "UNAUTHORIZED", "Invalid or expired access token.");
    }
  }

  async loadAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null> {
    const userRes = await this.pool.query<RawUserRow>(
      `SELECT id, email, password_hash, full_name, phone, preferred_locale,
              system_role, account_status, email_verified_at
       FROM user_profiles
       WHERE id = $1`,
      [userId]
    );
    const userRow = userRes.rows[0];
    if (!userRow) return null;

    const memRes = await this.pool.query<RawMembershipRow>(
      `SELECT m.organization_id, o.type AS organization_type, o.display_name,
              m.org_role, o.verification_status, o.verification_expires_at,
              statement_timestamp() AS now_ts
       FROM organization_members m
       JOIN organizations o ON o.id = m.organization_id
       WHERE m.user_id = $1 AND m.member_status = 'ACTIVE'`,
      [userId]
    );

    const memberships: UserOrgMembership[] = memRes.rows.map((row) => {
      const nowMs = new Date(row.now_ts).getTime();
      const expiresAtIso = toIso(row.verification_expires_at);
      const isCurrentlyApproved =
        row.verification_status === "APPROVED" &&
        (expiresAtIso === null || new Date(expiresAtIso).getTime() > nowMs);
      return {
        organizationId: row.organization_id,
        organizationType: row.organization_type,
        displayName: row.display_name,
        orgRole: row.org_role,
        verificationStatus: row.verification_status,
        verificationExpiresAt: expiresAtIso,
        isCurrentlyApproved,
      };
    });

    return {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      phone: userRow.phone,
      preferredLocale: userRow.preferred_locale,
      systemRole: userRow.system_role,
      accountStatus: userRow.account_status,
      emailVerifiedAt: toIso(userRow.email_verified_at),
      memberships,
    };
  }

  async register(input: RegisterInput): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hashPassword(input.password);
    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
    const rawVerifyToken = generateOpaqueToken(32);
    const verifyTokenHash = hashOpaqueToken(rawVerifyToken);
    const authSubjectId = `local:${randomUUID()}`;

    const client = await this.pool.connect();
    let userId: string;
    try {
      await client.query("BEGIN");

      const existing = await client.query<{ id: string }>(
        `SELECT id FROM user_profiles WHERE email = $1`,
        [email]
      );
      if ((existing.rowCount ?? 0) > 0) {
        throw new AppException(409, "VALIDATION_ERROR", "An account with this email already exists.");
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO user_profiles (
           auth_subject_id, email, password_hash, full_name, phone,
           preferred_locale, system_role, account_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'USER', 'ACTIVE')
         RETURNING id`,
        [
          authSubjectId,
          email,
          passwordHash,
          input.fullName,
          input.phone ?? null,
          input.preferredLocale,
        ]
      );
      userId = inserted.rows[0]!.id;

      await client.query(
        `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
         VALUES
           ($1, 'REFRESH', $2, NOW() + make_interval(days => $3)),
           ($1, 'EMAIL_VERIFY', $4, NOW() + make_interval(hours => $5))`,
        [userId, refreshTokenHash, REFRESH_TOKEN_TTL_DAYS, verifyTokenHash, EMAIL_VERIFY_TTL_HOURS]
      );

      await this.auditService.record(client, {
        actorId: userId,
        action: "USER_REGISTERED",
        entityType: "user_profile",
        entityId: userId,
        correlationId: input.correlationId,
        afterSummary: { email, preferredLocale: input.preferredLocale },
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }

    // Send verification email strictly AFTER DB commit (TDD §5.3 — never inside DB tx)
    const verifyUrl = `${getWebOrigin()}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;
    try {
      await this.emailProvider.send({
        to: email,
        subject: "Verify your FoodLoop email address",
        text: `Welcome to FoodLoop! Verify your email using this single-use link (expires in 24 hours):\n${verifyUrl}\n\nVerification token: ${rawVerifyToken}`,
      });
    } catch {
      // Do not fail registration if SMTP is transiently unreachable (TDD §5.3)
    }

    const user = (await this.loadAuthenticatedUser(userId))!;
    const accessToken = await this.signAccessToken(user);
    return { accessToken, refreshToken: rawRefreshToken, user };
  }

  async login(input: LoginInput): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    const userRes = await this.pool.query<RawUserRow>(
      `SELECT id, email, password_hash, full_name, phone, preferred_locale,
              system_role, account_status, email_verified_at
       FROM user_profiles
       WHERE email = $1`,
      [email]
    );
    const userRow = userRes.rows[0];

    if (!userRow || !userRow.password_hash) {
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      throw new AppException(401, "UNAUTHORIZED", "Invalid email or password.");
    }

    const passwordOk = await verifyPassword(input.password, userRow.password_hash);
    if (!passwordOk) {
      throw new AppException(401, "UNAUTHORIZED", "Invalid email or password.");
    }

    if (userRow.account_status !== "ACTIVE") {
      throw new AppException(403, "FORBIDDEN", "Account is suspended or deactivated.");
    }

    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = hashOpaqueToken(rawRefreshToken);

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1, 'REFRESH', $2, NOW() + make_interval(days => $3))`,
        [userRow.id, refreshTokenHash, REFRESH_TOKEN_TTL_DAYS]
      );
      await this.auditService.record(client, {
        actorId: userRow.id,
        action: "USER_LOGGED_IN",
        entityType: "user_profile",
        entityId: userRow.id,
        correlationId: input.correlationId,
      });
      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }

    const user = (await this.loadAuthenticatedUser(userRow.id))!;
    const accessToken = await this.signAccessToken(user);
    return { accessToken, refreshToken: rawRefreshToken, user };
  }

  /**
   * Rotates a refresh token. Reusing an already rotated token revokes ALL sessions for that user (TDD §7, T-36).
   */
  async refresh(rawRefreshToken: string, correlationId?: string): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new AppException(401, "UNAUTHORIZED", "Refresh token is required.");
    }

    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const newRawRefreshToken = generateOpaqueToken(32);
    const newRefreshHash = hashOpaqueToken(newRawRefreshToken);

    const client = await this.pool.connect();
    let userId: string;
    let rejection: AppException | null = null;

    try {
      await client.query("BEGIN");
      const tokenRes = await client.query<RawAuthTokenRow>(
        `SELECT id, user_id, purpose, expires_at, used_at, revoked_at,
                statement_timestamp() AS now_ts
         FROM auth_tokens
         WHERE token_hash = $1 AND purpose = 'REFRESH'
         FOR UPDATE`,
        [tokenHash]
      );
      const tokenRow = tokenRes.rows[0];
      if (!tokenRow) {
        await client.query("ROLLBACK");
        throw new AppException(401, "UNAUTHORIZED", "Invalid refresh token.");
      }

      userId = tokenRow.user_id;
      const nowMs = new Date(tokenRow.now_ts).getTime();

      // Reuse of an already rotated refresh token -> revoke EVERY session for this user (T-36)
      if (tokenRow.used_at !== null) {
        await client.query(
          `UPDATE auth_tokens
           SET revoked_at = statement_timestamp()
           WHERE user_id = $1 AND purpose = 'REFRESH' AND revoked_at IS NULL`,
          [userId]
        );
        await this.auditService.record(client, {
          actorId: userId,
          action: "REFRESH_TOKEN_REUSE_DETECTED",
          entityType: "user_profile",
          entityId: userId,
          correlationId,
          reason: "Rotated refresh token reused; all sessions revoked.",
        });
        await client.query("COMMIT");
        rejection = new AppException(
          401,
          "UNAUTHORIZED",
          "Refresh token reuse detected. All sessions have been revoked."
        );
      } else if (tokenRow.revoked_at !== null || new Date(tokenRow.expires_at).getTime() <= nowMs) {
        await client.query("ROLLBACK");
        throw new AppException(401, "UNAUTHORIZED", "Refresh token is expired or revoked.");
      } else {
        const userCheck = await client.query<{ account_status: string }>(
          `SELECT account_status FROM user_profiles WHERE id = $1`,
          [userId]
        );
        if (userCheck.rows[0]?.account_status !== "ACTIVE") {
          await client.query(
            `UPDATE auth_tokens
             SET revoked_at = statement_timestamp()
             WHERE user_id = $1 AND purpose = 'REFRESH' AND revoked_at IS NULL`,
            [userId]
          );
          await client.query("COMMIT");
          rejection = new AppException(403, "FORBIDDEN", "Account is suspended or deactivated.");
        } else {
          await client.query(
            `UPDATE auth_tokens SET used_at = statement_timestamp() WHERE id = $1`,
            [tokenRow.id]
          );
          await client.query(
            `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
             VALUES ($1, 'REFRESH', $2, NOW() + make_interval(days => $3))`,
            [userId, newRefreshHash, REFRESH_TOKEN_TTL_DAYS]
          );
          await client.query("COMMIT");
        }
      }
    } catch (err) {
      if (!(err instanceof AppException)) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // Ignore rollback error
        }
      }
      throw err;
    } finally {
      client.release();
    }

    if (rejection) {
      throw rejection;
    }

    const user = (await this.loadAuthenticatedUser(userId))!;
    const accessToken = await this.signAccessToken(user);
    return { accessToken, refreshToken: newRawRefreshToken, user };
  }

  async logout(rawRefreshToken: string | undefined, correlationId?: string): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    const res = await this.pool.query<{ user_id: string }>(
      `UPDATE auth_tokens
       SET revoked_at = NOW()
       WHERE token_hash = $1 AND purpose = 'REFRESH' AND revoked_at IS NULL
       RETURNING user_id`,
      [tokenHash]
    );
    const userId = res.rows[0]?.user_id;
    if (userId) {
      await this.auditService.record(null, {
        actorId: userId,
        action: "USER_LOGGED_OUT",
        entityType: "user_profile",
        entityId: userId,
        correlationId,
      });
    }
  }

  async forgotPassword(emailInput: string, correlationId?: string): Promise<void> {
    const email = emailInput.trim().toLowerCase();
    const userRes = await this.pool.query<{ id: string; account_status: string }>(
      `SELECT id, account_status FROM user_profiles WHERE email = $1`,
      [email]
    );
    const user = userRes.rows[0];
    if (!user || user.account_status !== "ACTIVE") {
      return;
    }

    const rawResetToken = generateOpaqueToken(32);
    const resetTokenHash = hashOpaqueToken(rawResetToken);

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE auth_tokens
         SET revoked_at = NOW()
         WHERE user_id = $1 AND purpose = 'PASSWORD_RESET' AND used_at IS NULL AND revoked_at IS NULL`,
        [user.id]
      );
      await client.query(
        `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1, 'PASSWORD_RESET', $2, NOW() + make_interval(hours => $3))`,
        [user.id, resetTokenHash, PASSWORD_RESET_TTL_HOURS]
      );
      await this.auditService.record(client, {
        actorId: user.id,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "user_profile",
        entityId: user.id,
        correlationId,
      });
      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }

    const resetUrl = `${getWebOrigin()}/reset-password?token=${encodeURIComponent(rawResetToken)}`;
    try {
      await this.emailProvider.send({
        to: email,
        subject: "Reset your FoodLoop password",
        text: `Use this single-use link to reset your FoodLoop password (expires in 1 hour):\n${resetUrl}\n\nReset token: ${rawResetToken}`,
      });
    } catch {
      // Do not leak SMTP errors on forgot-password (TDD §5.3)
    }
  }

  /**
   * Consumes single-use password reset token, updates Argon2id hash, and revokes all refresh sessions (T-36).
   */
  async resetPassword(rawToken: string, newPassword: string, correlationId?: string): Promise<void> {
    const tokenHash = hashOpaqueToken(rawToken);
    const newPasswordHash = await hashPassword(newPassword);

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tokenRes = await client.query<RawAuthTokenRow>(
        `SELECT id, user_id, purpose, expires_at, used_at, revoked_at,
                statement_timestamp() AS now_ts
         FROM auth_tokens
         WHERE token_hash = $1 AND purpose = 'PASSWORD_RESET'
         FOR UPDATE`,
        [tokenHash]
      );
      const tokenRow = tokenRes.rows[0];
      const nowMs = tokenRow ? new Date(tokenRow.now_ts).getTime() : Date.now();
      if (
        !tokenRow ||
        tokenRow.used_at !== null ||
        tokenRow.revoked_at !== null ||
        new Date(tokenRow.expires_at).getTime() <= nowMs
      ) {
        throw new AppException(400, "VALIDATION_ERROR", "Password reset token is invalid or expired.");
      }

      await client.query(
        `UPDATE auth_tokens SET used_at = statement_timestamp() WHERE id = $1`,
        [tokenRow.id]
      );
      await client.query(
        `UPDATE user_profiles
         SET password_hash = $2, updated_at = statement_timestamp()
         WHERE id = $1`,
        [tokenRow.user_id, newPasswordHash]
      );
      // Revoke ALL refresh sessions on password reset (TDD §7, T-36)
      await client.query(
        `UPDATE auth_tokens
         SET revoked_at = statement_timestamp()
         WHERE user_id = $1 AND purpose = 'REFRESH' AND revoked_at IS NULL`,
        [tokenRow.user_id]
      );

      await this.auditService.record(client, {
        actorId: tokenRow.user_id,
        action: "PASSWORD_RESET_COMPLETED",
        entityType: "user_profile",
        entityId: tokenRow.user_id,
        correlationId,
        reason: "Password reset completed; all active sessions revoked.",
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async verifyEmail(rawToken: string, correlationId?: string): Promise<void> {
    const tokenHash = hashOpaqueToken(rawToken);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const tokenRes = await client.query<RawAuthTokenRow>(
        `SELECT id, user_id, purpose, expires_at, used_at, revoked_at,
                statement_timestamp() AS now_ts
         FROM auth_tokens
         WHERE token_hash = $1 AND purpose = 'EMAIL_VERIFY'
         FOR UPDATE`,
        [tokenHash]
      );
      const tokenRow = tokenRes.rows[0];
      const nowMs = tokenRow ? new Date(tokenRow.now_ts).getTime() : Date.now();
      if (
        !tokenRow ||
        tokenRow.used_at !== null ||
        tokenRow.revoked_at !== null ||
        new Date(tokenRow.expires_at).getTime() <= nowMs
      ) {
        throw new AppException(400, "VALIDATION_ERROR", "Email verification token is invalid or expired.");
      }

      await client.query(
        `UPDATE auth_tokens SET used_at = statement_timestamp() WHERE id = $1`,
        [tokenRow.id]
      );
      await client.query(
        `UPDATE user_profiles
         SET email_verified_at = COALESCE(email_verified_at, statement_timestamp()),
             updated_at = statement_timestamp()
         WHERE id = $1`,
        [tokenRow.user_id]
      );

      await this.auditService.record(client, {
        actorId: tokenRow.user_id,
        action: "EMAIL_VERIFIED",
        entityType: "user_profile",
        entityId: tokenRow.user_id,
        correlationId,
      });

      await client.query("COMMIT");
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async updateProfile(userId: string, patch: UpdateProfileInput): Promise<AuthenticatedUser> {
    const sets: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (patch.fullName !== undefined) {
      sets.push(`full_name = $${idx++}`);
      values.push(patch.fullName);
    }
    if (patch.phone !== undefined) {
      sets.push(`phone = $${idx++}`);
      values.push(patch.phone);
    }
    if (patch.preferredLocale !== undefined) {
      sets.push(`preferred_locale = $${idx++}`);
      values.push(patch.preferredLocale);
    }

    if (sets.length > 0) {
      sets.push("updated_at = NOW()");
      values.push(userId);
      await this.pool.query(
        `UPDATE user_profiles SET ${sets.join(", ")} WHERE id = $${idx}`,
        values
      );
    }

    const updated = await this.loadAuthenticatedUser(userId);
    if (!updated) {
      throw new AppException(404, "NOT_FOUND", "User profile not found.");
    }
    return updated;
  }
}
