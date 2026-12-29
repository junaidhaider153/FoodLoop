import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  assertDonationTransition,
  assertReservationTransition,
  shouldReleaseAllocation,
  type AdminVerifyOrganizationBodySchema,
  type OrganizationType,
  type ReservationStatus,
  type VerificationStatus,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import {
  MAX_SIGNED_URL_TTL_SECONDS,
  STORAGE_PROVIDER,
  type StorageProvider,
} from "../storage/storage-provider.interface.js";

const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '3s'";
const STATEMENT_TIMEOUT_SQL = "SET LOCAL statement_timeout = '5s'";
const VERIFIED_BADGE_DISCLAIMER =
  "FoodLoop verified administrative registration records only; this does not imply PFA endorsement or per-listing food inspection.";

interface RawOrgRow {
  id: string;
  type: OrganizationType;
  legal_name: string;
  display_name: string;
  region_pack_id: string;
  pfa_license_number: string | null;
  pcc_registration_number: string | null;
  secondary_registration_no: string | null;
  contact_phone: string;
  contact_email: string;
  verification_status: VerificationStatus;
  verified_at: Date | string | null;
  verification_expires_at: Date | string | null;
  suspension_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface OpenReservationRow {
  id: string;
  donation_id: string;
  recipient_organization_id: string;
  requested_by: string;
  requested_quantity: string;
  status: ReservationStatus;
  allocation_released: boolean;
  donor_confirmed_handover_at: Date | string | null;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class AdminVerificationService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(STORAGE_PROVIDER) private readonly storageProvider: StorageProvider,
    private readonly auditService: AuditService
  ) {}

  async listOrganizationsQueue(query: {
    status?: string;
    type?: string;
    page: number;
    pageSize: number;
  }) {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (query.status && query.status !== "ALL") {
      conditions.push(`o.verification_status = $${idx++}`);
      values.push(query.status);
    } else if (!query.status) {
      conditions.push(`o.verification_status = 'UNDER_REVIEW'`);
    }

    if (query.type) {
      conditions.push(`o.type = $${idx++}`);
      values.push(query.type);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (query.page - 1) * query.pageSize;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM organizations o ${whereSql}`,
      values
    );

    const rowsRes = await this.pool.query<
      RawOrgRow & {
        city: string | null;
        area_public_label: string | null;
        exact_address: string | null;
        doc_count: number;
      }
    >(
      `SELECT o.*, l.city, l.area_public_label, l.exact_address,
              (SELECT COUNT(*)::int FROM verification_documents d
               WHERE d.organization_id = o.id AND d.status <> 'PURGED') AS doc_count
       FROM organizations o
       LEFT JOIN organization_locations l
         ON l.organization_id = o.id AND l.is_primary = true AND l.is_active = true
       ${whereSql}
       ORDER BY o.updated_at ASC, o.id ASC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...values, query.pageSize, offset]
    );

    const orgIds = rowsRes.rows.map((r) => r.id);
    const docsByOrg = new Map<string, Array<Record<string, unknown>>>();
    if (orgIds.length > 0) {
      const docsRes = await this.pool.query<{
        id: string;
        organization_id: string;
        doc_type: string;
        detected_mime_type: string;
        file_size_bytes: number;
        sha256_checksum: string;
        status: string;
        issue_date: Date | null;
        expires_at: Date | null;
        created_at: Date;
      }>(
        `SELECT id, organization_id, doc_type, detected_mime_type, file_size_bytes,
                sha256_checksum, status, issue_date, expires_at, created_at
         FROM verification_documents
         WHERE organization_id = ANY($1::uuid[]) AND status <> 'PURGED'
         ORDER BY created_at DESC`,
        [orgIds]
      );
      for (const d of docsRes.rows) {
        const arr = docsByOrg.get(d.organization_id) ?? [];
        arr.push({
          id: d.id,
          docType: d.doc_type,
          detectedMimeType: d.detected_mime_type,
          fileSizeBytes: d.file_size_bytes,
          sha256Checksum: d.sha256_checksum,
          status: d.status,
          issueDate: toIso(d.issue_date),
          expiresAt: toIso(d.expires_at),
          createdAt: toIso(d.created_at),
        });
        docsByOrg.set(d.organization_id, arr);
      }
    }

    return {
      page: query.page,
      pageSize: query.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      verifiedBadgeDisclaimer: VERIFIED_BADGE_DISCLAIMER,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        type: r.type,
        legalName: r.legal_name,
        displayName: r.display_name,
        regionPackId: r.region_pack_id,
        pfaLicenseNumber: r.pfa_license_number,
        pccRegistrationNumber: r.pcc_registration_number,
        secondaryRegistrationNo: r.secondary_registration_no,
        contactPhone: r.contact_phone,
        contactEmail: r.contact_email,
        verificationStatus: r.verification_status,
        verifiedAt: toIso(r.verified_at),
        verificationExpiresAt: toIso(r.verification_expires_at),
        suspensionReason: r.suspension_reason,
        primaryLocation: r.city
          ? {
              city: r.city,
              areaPublicLabel: r.area_public_label,
              exactAddress: r.exact_address,
            }
          : null,
        documentCount: r.doc_count,
        documents: docsByOrg.get(r.id) ?? [],
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
    };
  }

  /**
   * Generates a <=5-minute signed download URL for a private verification document
   * and records a mandatory audit_logs entry on every admin view (ADR-010, T-11).
   */
  async getAuditedDocumentSignedUrl(
    admin: AuthenticatedUser,
    docId: string,
    correlationId?: string
  ): Promise<{ docId: string; url: string; expiresAt: string; detectedMimeType: string }> {
    const docRes = await this.pool.query<{
      id: string;
      organization_id: string;
      doc_type: string;
      private_object_key: string;
      detected_mime_type: string;
      status: string;
    }>(
      `SELECT id, organization_id, doc_type, private_object_key, detected_mime_type, status
       FROM verification_documents
       WHERE id = $1`,
      [docId]
    );

    const doc = docRes.rows[0];
    if (!doc || doc.status === "PURGED") {
      throw new AppException(404, "NOT_FOUND", "Verification document not found.");
    }

    // Generate <= 300s signed URL outside DB transaction (ADR-005)
    const signed = await this.storageProvider.getSignedDownloadUrl({
      objectKey: doc.private_object_key,
      expiresInSeconds: MAX_SIGNED_URL_TTL_SECONDS,
    });

    await this.auditService.record(null, {
      actorId: admin.id,
      organizationId: doc.organization_id,
      action: "VERIFICATION_DOCUMENT_VIEWED",
      entityType: "verification_document",
      entityId: doc.id,
      correlationId,
      afterSummary: {
        docType: doc.doc_type,
        expiresAt: signed.expiresAt,
      },
    });

    return {
      docId: doc.id,
      url: signed.url,
      expiresAt: signed.expiresAt,
      detectedMimeType: doc.detected_mime_type,
    };
  }

  /**
   * Approves, rejects, or suspends an organization (T3.1, TDD §9, T-26).
   * Suspension executes in a single transaction locking organizations -> donations -> reservations,
   * withdrawing open donor listings, cancelling unhanded-over reservations, releasing stock once,
   * and leaving handed-over reservations untouched.
   */
  async decideVerification(
    admin: AuthenticatedUser,
    organizationId: string,
    body: z.infer<typeof AdminVerifyOrganizationBodySchema>,
    correlationId?: string
  ) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(LOCK_TIMEOUT_SQL);
      await client.query(STATEMENT_TIMEOUT_SQL);

      // Lock organization FIRST (TDD §9 lock order: organizations -> donations -> reservations)
      const orgRes = await client.query<RawOrgRow>(
        `SELECT * FROM organizations WHERE id = $1 FOR NO KEY UPDATE`,
        [organizationId]
      );
      const org = orgRes.rows[0];
      if (!org) {
        throw new AppException(404, "NOT_FOUND", "Organization not found.");
      }

      const previousStatus = org.verification_status;
      let withdrawnListings = 0;
      let cancelledReservations = 0;
      let preservedHandedOverReservations = 0;

      if (body.decision === "APPROVED") {
        if (org.verification_status !== "UNDER_REVIEW") {
          throw new AppException(
            409,
            "INVALID_STATE_TRANSITION",
            `Only UNDER_REVIEW organizations can be approved (current status: ${org.verification_status}).`
          );
        }
        if (!body.nactaProscribedListChecked) {
          throw new AppException(
            422,
            "VALIDATION_ERROR",
            "NACTA proscribed-list check is mandatory before approving an organization."
          );
        }
        if (body.documentAuthenticityReviewed !== true) {
          throw new AppException(
            422,
            "VALIDATION_ERROR",
            "Admin must confirm documentAuthenticityReviewed=true before approving."
          );
        }
        if (org.type === "RECIPIENT_NGO" && body.pccQrOrPortalChecked !== true) {
          throw new AppException(
            422,
            "VALIDATION_ERROR",
            "Punjab Charity Commission check (pccQrOrPortalChecked=true) is mandatory before approving a recipient NGO."
          );
        }

        const expiresAt = body.verificationExpiresAt
          ? new Date(body.verificationExpiresAt)
          : new Date(Date.now() + 365 * 86_400_000);

        await client.query(
          `UPDATE organizations
           SET verification_status = 'APPROVED',
               nacta_checked_at = statement_timestamp(),
               nacta_checked_by = $2,
               verified_at = statement_timestamp(),
               verified_by = $2,
               verification_expires_at = $3,
               suspension_reason = NULL,
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [organizationId, admin.id, expiresAt]
        );

        await client.query(
          `UPDATE verification_documents
           SET status = 'APPROVED',
               reviewed_by = $2,
               reviewed_at = statement_timestamp(),
               rejection_reason = NULL,
               purge_after_at = NULL
           WHERE organization_id = $1 AND status = 'SUBMITTED'`,
          [organizationId, admin.id]
        );

        await this.auditService.record(client, {
          actorId: admin.id,
          organizationId,
          action: "ORGANIZATION_VERIFICATION_APPROVED",
          entityType: "organization",
          entityId: organizationId,
          correlationId,
          reason: body.reason,
          beforeSummary: { verificationStatus: previousStatus },
          afterSummary: {
            verificationStatus: "APPROVED",
            nactaProscribedListChecked: true,
            pccQrOrPortalChecked: Boolean(body.pccQrOrPortalChecked),
            documentAuthenticityReviewed: true,
            verificationExpiresAt: expiresAt.toISOString(),
          },
        });
      } else if (body.decision === "REJECTED") {
        if (!["UNDER_REVIEW", "PENDING_SUBMISSION"].includes(org.verification_status)) {
          throw new AppException(
            409,
            "INVALID_STATE_TRANSITION",
            `Cannot reject organization in status ${org.verification_status}.`
          );
        }

        await client.query(
          `UPDATE organizations
           SET verification_status = 'REJECTED',
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [organizationId]
        );

        // PECA data retention: purge rejected application documents after 90 days
        await client.query(
          `UPDATE verification_documents
           SET status = 'REJECTED',
               reviewed_by = $2,
               reviewed_at = statement_timestamp(),
               rejection_reason = $3,
               purge_after_at = statement_timestamp() + interval '90 days'
           WHERE organization_id = $1 AND status = 'SUBMITTED'`,
          [organizationId, admin.id, body.reason]
        );

        await this.auditService.record(client, {
          actorId: admin.id,
          organizationId,
          action: "ORGANIZATION_VERIFICATION_REJECTED",
          entityType: "organization",
          entityId: organizationId,
          correlationId,
          reason: body.reason,
          beforeSummary: { verificationStatus: previousStatus },
          afterSummary: { verificationStatus: "REJECTED" },
        });
      } else {
        // SUSPENDED — TDD §9 cascade in strict lock order: organizations -> donations -> reservations
        await client.query(
          `UPDATE organizations
           SET verification_status = 'SUSPENDED',
               suspension_reason = $2,
               updated_at = statement_timestamp()
           WHERE id = $1`,
          [organizationId, body.reason]
        );

        await client.query(
          `UPDATE verification_documents
           SET purge_after_at = COALESCE(purge_after_at, statement_timestamp() + interval '365 days')
           WHERE organization_id = $1 AND status <> 'PURGED'`,
          [organizationId]
        );

        if (org.type === "FOOD_DONOR") {
          // Lock all published donations belonging to this donor in deterministic ID order
          const pubDonations = await client.query<{ id: string; status: "PUBLISHED" }>(
            `SELECT id, status
             FROM donations
             WHERE donor_organization_id = $1 AND status = 'PUBLISHED'
             ORDER BY id ASC
             FOR UPDATE`,
            [organizationId]
          );

          const donationIds = pubDonations.rows.map((d) => d.id);
          for (const d of pubDonations.rows) {
            const nextDonationStatus = assertDonationTransition(d.status, "WITHDRAW");
            await client.query(
              `UPDATE donations
               SET status = $2, updated_at = statement_timestamp()
               WHERE id = $1`,
              [d.id, nextDonationStatus]
            );
            withdrawnListings += 1;
          }

          if (donationIds.length > 0) {
            // Lock open reservations on withdrawn donations
            const openRes = await client.query<OpenReservationRow>(
              `SELECT id, donation_id, recipient_organization_id, requested_by,
                      requested_quantity, status, allocation_released, donor_confirmed_handover_at
               FROM reservations
               WHERE donation_id = ANY($1::uuid[])
                 AND status IN ('REQUESTED', 'ACCEPTED', 'READY_FOR_PICKUP')
               ORDER BY donation_id ASC, id ASC
               FOR UPDATE`,
              [donationIds]
            );

            for (const r of openRes.rows) {
              if (r.donor_confirmed_handover_at !== null) {
                preservedHandedOverReservations += 1;
                continue;
              }
              const nextResStatus = assertReservationTransition(r.status, "CANCEL");
              if (shouldReleaseAllocation(nextResStatus) && !r.allocation_released) {
                await client.query(
                  `UPDATE donations
                   SET committed_quantity = committed_quantity - $2::numeric(12,3),
                       updated_at = statement_timestamp()
                   WHERE id = $1`,
                  [r.donation_id, r.requested_quantity]
                );
                await client.query(
                  `UPDATE reservations
                   SET status = $2,
                       allocation_released = true,
                       decision_by = $3,
                       decision_at = statement_timestamp(),
                       decision_reason = $4,
                       updated_at = statement_timestamp()
                   WHERE id = $1`,
                  [r.id, nextResStatus, admin.id, `Donor suspended: ${body.reason}`]
                );
                await client.query(
                  `UPDATE collection_tokens
                   SET revoked_at = statement_timestamp()
                   WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
                  [r.id]
                );
                await client.query(
                  `INSERT INTO collection_events (
                     reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
                   )
                   VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3), $6)`,
                  [r.id, admin.id, r.status, nextResStatus, r.requested_quantity, `Donor suspended: ${body.reason}`]
                );
                await client.query(
                  `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
                   VALUES ($1, 'RESERVATION_CANCELLED', 'reservation', $2, $3, $4)`,
                  [
                    r.requested_by,
                    r.id,
                    "Reservation cancelled",
                    "The donor organization was suspended by platform administrators; your uncollected reservation was cancelled.",
                  ]
                );
                cancelledReservations += 1;
              }
            }
          }
        } else {
          // RECIPIENT_NGO suspension: find distinct parent donations first, lock donations -> reservations (ADR-002)
          const candDonations = await client.query<{ donation_id: string }>(
            `SELECT DISTINCT donation_id
             FROM reservations
             WHERE recipient_organization_id = $1
               AND status IN ('REQUESTED', 'ACCEPTED', 'READY_FOR_PICKUP')
             ORDER BY donation_id ASC`,
            [organizationId]
          );
          const donationIds = candDonations.rows.map((r) => r.donation_id);

          if (donationIds.length > 0) {
            // Lock parent donations FIRST in deterministic ID order
            const lockedDonations = await client.query<{ id: string; created_by: string }>(
              `SELECT id, created_by
               FROM donations
               WHERE id = ANY($1::uuid[])
               ORDER BY id ASC
               FOR UPDATE`,
              [donationIds]
            );
            const creatorByDonation = new Map(lockedDonations.rows.map((d) => [d.id, d.created_by]));

            const openRes = await client.query<OpenReservationRow>(
              `SELECT id, donation_id, recipient_organization_id, requested_by,
                      requested_quantity, status, allocation_released, donor_confirmed_handover_at
               FROM reservations
               WHERE recipient_organization_id = $1
                 AND donation_id = ANY($2::uuid[])
                 AND status IN ('REQUESTED', 'ACCEPTED', 'READY_FOR_PICKUP')
               ORDER BY donation_id ASC, id ASC
               FOR UPDATE`,
              [organizationId, donationIds]
            );

            for (const r of openRes.rows) {
              if (r.donor_confirmed_handover_at !== null) {
                preservedHandedOverReservations += 1;
                continue;
              }
              const nextResStatus = assertReservationTransition(r.status, "CANCEL");
              if (shouldReleaseAllocation(nextResStatus) && !r.allocation_released) {
                await client.query(
                  `UPDATE donations
                   SET committed_quantity = committed_quantity - $2::numeric(12,3),
                       updated_at = statement_timestamp()
                   WHERE id = $1`,
                  [r.donation_id, r.requested_quantity]
                );
                await client.query(
                  `UPDATE reservations
                   SET status = $2,
                       allocation_released = true,
                       decision_by = $3,
                       decision_at = statement_timestamp(),
                       decision_reason = $4,
                       updated_at = statement_timestamp()
                   WHERE id = $1`,
                  [r.id, nextResStatus, admin.id, `Recipient NGO suspended: ${body.reason}`]
                );
                await client.query(
                  `UPDATE collection_tokens
                   SET revoked_at = statement_timestamp()
                   WHERE reservation_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
                  [r.id]
                );
                await client.query(
                  `INSERT INTO collection_events (
                     reservation_id, actor_id, event_type, from_status, to_status, observed_quantity, notes
                   )
                   VALUES ($1, $2, 'STATE_TRANSITION', $3, $4, $5::numeric(12,3), $6)`,
                  [
                    r.id,
                    admin.id,
                    r.status,
                    nextResStatus,
                    r.requested_quantity,
                    `Recipient NGO suspended: ${body.reason}`,
                  ]
                );
                const donorUser = creatorByDonation.get(r.donation_id);
                if (donorUser) {
                  await client.query(
                    `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
                     VALUES ($1, 'RESERVATION_CANCELLED', 'reservation', $2, $3, $4)`,
                    [
                      donorUser,
                      r.id,
                      "Reservation cancelled",
                      "The recipient organization was suspended; reserved quantity has been returned to your listing.",
                    ]
                  );
                }
                cancelledReservations += 1;
              }
            }
          }
        }

        await this.auditService.record(client, {
          actorId: admin.id,
          organizationId,
          action: "ORGANIZATION_SUSPENDED",
          entityType: "organization",
          entityId: organizationId,
          correlationId,
          reason: body.reason,
          beforeSummary: { verificationStatus: previousStatus },
          afterSummary: {
            verificationStatus: "SUSPENDED",
            withdrawnListings,
            cancelledReservations,
            preservedHandedOverReservations,
          },
        });
      }

      // Notify all active org members (in-app + EMAIL outbox per TDD §5.3)
      const membersRes = await client.query<{ user_id: string }>(
        `SELECT user_id FROM organization_members
         WHERE organization_id = $1 AND member_status = 'ACTIVE'`,
        [organizationId]
      );
      const eventName = `ORGANIZATION_${body.decision}`;
      const title =
        body.decision === "APPROVED"
          ? "Organization approved"
          : body.decision === "REJECTED"
            ? "Organization verification rejected"
            : "Organization suspended";
      for (const m of membersRes.rows) {
        await client.query(
          `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
           VALUES ($1, $2, 'organization', $3, $4, $5)`,
          [m.user_id, eventName, organizationId, title, body.reason]
        );
        await client.query(
          `INSERT INTO notification_outbox (event_key, channel, recipient_user_id, payload)
           VALUES ($1, 'EMAIL', $2, $3::jsonb)
           ON CONFLICT (event_key) DO NOTHING`,
          [
            `org_${body.decision.toLowerCase()}:${organizationId}:${m.user_id}:${Date.now()}:EMAIL`,
            m.user_id,
            JSON.stringify({
              event: eventName,
              organizationId,
              decision: body.decision,
              reason: body.reason,
              ...(body.decision === "APPROVED" ? { disclaimer: VERIFIED_BADGE_DISCLAIMER } : {}),
            }),
          ]
        );
      }

      await client.query("COMMIT");

      return {
        id: organizationId,
        verificationStatus: body.decision,
        withdrawnListings,
        cancelledReservations,
        preservedHandedOverReservations,
        ...(body.decision === "APPROVED" ? { verifiedBadgeDisclaimer: VERIFIED_BADGE_DISCLAIMER } : {}),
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

  async listAuditLogs(query: {
    entityType?: string;
    entityId?: string;
    action?: string;
    page: number;
    pageSize: number;
  }) {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (query.entityType) {
      conditions.push(`entity_type = $${idx++}`);
      values.push(query.entityType);
    }
    if (query.entityId) {
      conditions.push(`entity_id = $${idx++}`);
      values.push(query.entityId);
    }
    if (query.action) {
      conditions.push(`action = $${idx++}`);
      values.push(query.action);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (query.page - 1) * query.pageSize;

    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM audit_logs ${whereSql}`,
      values
    );

    const rowsRes = await this.pool.query<{
      id: string;
      actor_id: string | null;
      organization_id: string | null;
      action: string;
      entity_type: string;
      entity_id: string;
      correlation_id: string;
      reason: string | null;
      before_summary: Record<string, unknown> | null;
      after_summary: Record<string, unknown> | null;
      happened_at: Date;
    }>(
      `SELECT id, actor_id, organization_id, action, entity_type, entity_id,
              correlation_id, reason, before_summary, after_summary, happened_at
       FROM audit_logs
       ${whereSql}
       ORDER BY happened_at DESC, id DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...values, query.pageSize, offset]
    );

    return {
      page: query.page,
      pageSize: query.pageSize,
      total: countRes.rows[0]?.total ?? 0,
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        actorId: r.actor_id,
        organizationId: r.organization_id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        correlationId: r.correlation_id,
        reason: r.reason,
        beforeSummary: r.before_summary,
        afterSummary: r.after_summary,
        happenedAt: r.happened_at.toISOString(),
      })),
    };
  }
}
