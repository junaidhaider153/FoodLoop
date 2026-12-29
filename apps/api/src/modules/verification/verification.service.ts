import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import type { DocumentType, OrganizationType, VerificationStatus } from "@foodloop/contracts";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import {
  ALLOWED_PRIVATE_DOC_MIMES,
  STORAGE_PROVIDER,
  type StorageProvider,
} from "../storage/storage-provider.interface.js";

export interface UploadVerificationDocumentInput {
  organizationId: string;
  docType: DocumentType;
  issueDate?: string;
  expiresAt?: string;
  buffer: Buffer;
  correlationId?: string;
}

export interface VerificationDocumentDto {
  id: string;
  organizationId: string;
  docType: DocumentType;
  detectedMimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  status: string;
  issueDate: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface OrgCheckRow {
  id: string;
  type: OrganizationType;
  legal_name: string;
  display_name: string;
  region_pack_id: string;
  pfa_license_number: string | null;
  pcc_registration_number: string | null;
  verification_status: VerificationStatus;
}

@Injectable()
export class VerificationService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(STORAGE_PROVIDER) private readonly storageProvider: StorageProvider,
    private readonly auditService: AuditService
  ) {}

  private async assertOrgAdmin(user: AuthenticatedUser, organizationId: string): Promise<void> {
    if (user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN") return;
    const res = await this.pool.query<{ org_role: string }>(
      `SELECT org_role
       FROM organization_members
       WHERE user_id = $1 AND organization_id = $2 AND member_status = 'ACTIVE'`,
      [user.id, organizationId]
    );
    if (res.rows[0]?.org_role !== "ORG_ADMIN") {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only an active organization admin can manage verification documents."
      );
    }
  }

  /**
   * Uploads verification document through API -> private S3 bucket FIRST (outside DB tx, ADR-005 & TDD §10),
   * then inserts the verification_documents metadata row + audit log.
   */
  async uploadDocument(
    user: AuthenticatedUser,
    input: UploadVerificationDocumentInput
  ): Promise<VerificationDocumentDto> {
    await this.assertOrgAdmin(user, input.organizationId);

    const orgRes = await this.pool.query<{ id: string; verification_status: VerificationStatus }>(
      `SELECT id, verification_status FROM organizations WHERE id = $1`,
      [input.organizationId]
    );
    const org = orgRes.rows[0];
    if (!org) {
      throw new AppException(404, "NOT_FOUND", "Organization not found.");
    }
    if (!["PENDING_SUBMISSION", "REJECTED", "APPROVED"].includes(org.verification_status)) {
      throw new AppException(
        409,
        "INVALID_STATE_TRANSITION",
        `Cannot upload verification documents while organization is ${org.verification_status}.`
      );
    }

    // Upload to private S3 bucket BEFORE opening any DB transaction (ADR-005, TDD §10)
    const uploaded = await this.storageProvider.uploadPrivateDocument({
      organizationId: input.organizationId,
      buffer: input.buffer,
      allowedMimes: ALLOWED_PRIVATE_DOC_MIMES,
    });

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const docRes = await client.query<{
        id: string;
        organization_id: string;
        doc_type: DocumentType;
        detected_mime_type: string;
        file_size_bytes: number;
        sha256_checksum: string;
        status: string;
        issue_date: Date | null;
        expires_at: Date | null;
        created_at: Date;
      }>(
        `INSERT INTO verification_documents (
           organization_id, uploaded_by, doc_type, private_object_key,
           detected_mime_type, file_size_bytes, sha256_checksum,
           issue_date, expires_at, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'SUBMITTED')
         RETURNING id, organization_id, doc_type, detected_mime_type,
                   file_size_bytes, sha256_checksum, status, issue_date,
                   expires_at, created_at`,
        [
          input.organizationId,
          user.id,
          input.docType,
          uploaded.objectKey,
          uploaded.detectedMimeType,
          uploaded.fileSizeBytes,
          uploaded.sha256Checksum,
          input.issueDate ? new Date(input.issueDate) : null,
          input.expiresAt ? new Date(input.expiresAt) : null,
        ]
      );
      const doc = docRes.rows[0]!;

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: input.organizationId,
        action: "VERIFICATION_DOCUMENT_UPLOADED",
        entityType: "verification_document",
        entityId: doc.id,
        correlationId: input.correlationId,
        afterSummary: {
          docType: doc.doc_type,
          detectedMimeType: doc.detected_mime_type,
          fileSizeBytes: doc.file_size_bytes,
          sha256Checksum: doc.sha256_checksum,
        },
      });

      await client.query("COMMIT");

      return {
        id: doc.id,
        organizationId: doc.organization_id,
        docType: doc.doc_type,
        detectedMimeType: doc.detected_mime_type,
        fileSizeBytes: doc.file_size_bytes,
        sha256Checksum: doc.sha256_checksum,
        status: doc.status,
        issueDate: doc.issue_date ? doc.issue_date.toISOString() : null,
        expiresAt: doc.expires_at ? doc.expires_at.toISOString() : null,
        createdAt: doc.created_at.toISOString(),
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

  /**
   * Submits or resubmits an organization (PENDING_SUBMISSION | REJECTED -> UNDER_REVIEW),
   * enforcing all pk-punjab required fields and statutory documents from configs/compliance_punjab.yaml.
   */
  async submitForReview(
    user: AuthenticatedUser,
    organizationId: string,
    correlationId?: string
  ): Promise<{ id: string; verificationStatus: VerificationStatus }> {
    await this.assertOrgAdmin(user, organizationId);

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const orgRes = await client.query<OrgCheckRow>(
        `SELECT id, type, legal_name, display_name, region_pack_id,
                pfa_license_number, pcc_registration_number, verification_status
         FROM organizations
         WHERE id = $1
         FOR UPDATE`,
        [organizationId]
      );
      const org = orgRes.rows[0];
      if (!org) {
        throw new AppException(404, "NOT_FOUND", "Organization not found.");
      }

      if (!["PENDING_SUBMISSION", "REJECTED"].includes(org.verification_status)) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          `Organization in status ${org.verification_status} cannot be submitted for review.`
        );
      }

      const locRes = await client.query<{ exact_address: string }>(
        `SELECT exact_address
         FROM organization_locations
         WHERE organization_id = $1 AND is_primary = true AND is_active = true
         LIMIT 1`,
        [organizationId]
      );
      const hasPrimaryAddress = Boolean(locRes.rows[0]?.exact_address?.trim());

      const docsRes = await client.query<{ doc_type: DocumentType }>(
        `SELECT doc_type
         FROM verification_documents
         WHERE organization_id = $1 AND status IN ('SUBMITTED', 'APPROVED')`,
        [organizationId]
      );
      const uploadedTypes = new Set(docsRes.rows.map((r) => r.doc_type));

      const missing: string[] = [];
      if (!org.legal_name?.trim()) missing.push("legalName");
      if (!hasPrimaryAddress) missing.push("primaryLocation.exactAddress");

      // Enforce configs/compliance_punjab.yaml requirements
      if (!org.pfa_license_number?.trim()) {
        missing.push("pfaLicenseNumber");
      }
      if (!uploadedTypes.has("PFA_LICENSE")) {
        missing.push("document:PFA_LICENSE");
      }

      if (org.type === "RECIPIENT_NGO") {
        if (!org.pcc_registration_number?.trim()) {
          missing.push("pccRegistrationNumber");
        }
        if (!uploadedTypes.has("PCC_CERTIFICATE")) {
          missing.push("document:PCC_CERTIFICATE");
        }
      }

      if (missing.length > 0) {
        throw new AppException(
          422,
          "VALIDATION_ERROR",
          `Missing required Punjab compliance fields or documents: ${missing.join(", ")}`,
          { details: { missing } }
        );
      }

      await client.query(
        `UPDATE organizations
         SET verification_status = 'UNDER_REVIEW',
             updated_at = NOW()
         WHERE id = $1`,
        [organizationId]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId,
        action: "ORGANIZATION_SUBMITTED_FOR_VERIFICATION",
        entityType: "organization",
        entityId: organizationId,
        correlationId,
        beforeSummary: { verificationStatus: org.verification_status },
        afterSummary: { verificationStatus: "UNDER_REVIEW" },
      });

      // Notify all active admins via in-app inbox (TDD §5.3)
      await client.query(
        `INSERT INTO notifications (user_id, event_type, entity_type, entity_id, title, body)
         SELECT id, 'VERIFICATION_SUBMITTED', 'organization', $1, $2, $3
         FROM user_profiles
         WHERE system_role IN ('ADMIN', 'SUPER_ADMIN') AND account_status = 'ACTIVE'`,
        [
          organizationId,
          `Verification submitted: ${org.display_name}`,
          `${org.display_name} (${org.type}) submitted documents for verification review.`,
        ]
      );

      await client.query("COMMIT");

      return {
        id: organizationId,
        verificationStatus: "UNDER_REVIEW",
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
}
