import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import {
  fuzzPublicCoordinate,
  type OrganizationType,
  type VerificationStatus,
} from "@foodloop/contracts";
import type { z } from "zod";
import type {
  CreateOrganizationBodySchema,
  UpdateOrganizationBodySchema,
  UpdateOrganizationSettingsBodySchema,
} from "@foodloop/contracts";
import { AppException } from "../../common/app-exception.js";
import { DATABASE_POOL } from "../../database/database.module.js";
import { AuditService } from "../audit/audit.service.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";

export interface OrganizationLocationDto {
  id: string;
  label: string;
  city: string;
  areaPublicLabel: string;
  exactAddress?: string;
  pickupInstructions?: string | null;
  lat?: number;
  lng?: number;
  publicLat: number;
  publicLng: number;
  isPrimary: boolean;
}

export interface VerificationDocumentSummaryDto {
  id: string;
  docType: string;
  detectedMimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  status: string;
  issueDate: string | null;
  expiresAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface OrganizationDetailDto {
  id: string;
  type: OrganizationType;
  legalName?: string;
  displayName: string;
  regionPackId: string;
  pfaLicenseNumber?: string | null;
  pccRegistrationNumber?: string | null;
  secondaryRegistrationNo?: string | null;
  contactPhone?: string;
  contactEmail?: string;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  verificationExpiresAt: string | null;
  autoAcceptVerifiedNgos?: boolean;
  aiAssistantOptIn?: boolean;
  whatsappWebhookUrl?: string | null;
  suspensionReason?: string | null;
  latestRejectionReason?: string | null;
  primaryLocation: OrganizationLocationDto | null;
  documents?: VerificationDocumentSummaryDto[];
  createdAt: string;
  updatedAt: string;
}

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
  auto_accept_verified_ngos: boolean;
  ai_assistant_opt_in: boolean;
  whatsapp_webhook_url: string | null;
  suspension_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RawLocationRow {
  id: string;
  organization_id: string;
  label: string;
  city: string;
  area_public_label: string;
  exact_address: string;
  pickup_instructions: string | null;
  lat: number;
  lng: number;
  public_lat: number;
  public_lng: number;
  is_primary: boolean;
}

interface RawDocumentRow {
  id: string;
  doc_type: string;
  detected_mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  status: string;
  issue_date: Date | string | null;
  expires_at: Date | string | null;
  rejection_reason: string | null;
  created_at: Date | string;
}

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly auditService: AuditService
  ) {}

  private isAdmin(user: AuthenticatedUser): boolean {
    return user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN";
  }

  private async isMemberOf(
    userId: string,
    organizationId: string,
    requiredRole?: "ORG_ADMIN"
  ): Promise<boolean> {
    const res = await this.pool.query<{ org_role: string }>(
      `SELECT org_role
       FROM organization_members
       WHERE user_id = $1 AND organization_id = $2 AND member_status = 'ACTIVE'`,
      [userId, organizationId]
    );
    const row = res.rows[0];
    if (!row) return false;
    if (requiredRole && row.org_role !== requiredRole) return false;
    return true;
  }

  private async buildOrganizationDetail(
    org: RawOrgRow,
    includePrivate: boolean
  ): Promise<OrganizationDetailDto> {
    const locRes = await this.pool.query<RawLocationRow>(
      `SELECT id, organization_id, label, city, area_public_label, exact_address,
              pickup_instructions,
              ST_Y(location) AS lat, ST_X(location) AS lng,
              ST_Y(public_location) AS public_lat, ST_X(public_location) AS public_lng,
              is_primary
       FROM organization_locations
       WHERE organization_id = $1 AND is_primary = true AND is_active = true
       LIMIT 1`,
      [org.id]
    );
    const locRow = locRes.rows[0] ?? null;

    // Never expose NGO shelter location publicly to outsiders (ADR-010, configs/geospatial.yaml)
    let primaryLocation: OrganizationLocationDto | null = null;
    if (locRow) {
      if (includePrivate) {
        primaryLocation = {
          id: locRow.id,
          label: locRow.label,
          city: locRow.city,
          areaPublicLabel: locRow.area_public_label,
          exactAddress: locRow.exact_address,
          pickupInstructions: locRow.pickup_instructions,
          lat: Number(locRow.lat),
          lng: Number(locRow.lng),
          publicLat: Number(locRow.public_lat),
          publicLng: Number(locRow.public_lng),
          isPrimary: locRow.is_primary,
        };
      } else if (org.type === "FOOD_DONOR") {
        primaryLocation = {
          id: locRow.id,
          label: locRow.label,
          city: locRow.city,
          areaPublicLabel: locRow.area_public_label,
          publicLat: Number(locRow.public_lat),
          publicLng: Number(locRow.public_lng),
          isPrimary: locRow.is_primary,
        };
      }
    }

    if (!includePrivate) {
      return {
        id: org.id,
        type: org.type,
        displayName: org.display_name,
        regionPackId: org.region_pack_id,
        verificationStatus: org.verification_status,
        verifiedAt: toIso(org.verified_at),
        verificationExpiresAt: toIso(org.verification_expires_at),
        primaryLocation,
        createdAt: toIso(org.created_at)!,
        updatedAt: toIso(org.updated_at)!,
      };
    }

    const docsRes = await this.pool.query<RawDocumentRow>(
      `SELECT id, doc_type, detected_mime_type, file_size_bytes, sha256_checksum,
              status, issue_date, expires_at, rejection_reason, created_at
       FROM verification_documents
       WHERE organization_id = $1 AND status <> 'PURGED'
       ORDER BY created_at DESC`,
      [org.id]
    );

    const rejRes = await this.pool.query<{ reason: string | null }>(
      `SELECT reason
       FROM audit_logs
       WHERE entity_type = 'organization' AND entity_id = $1
         AND action = 'ORGANIZATION_VERIFICATION_REJECTED'
       ORDER BY happened_at DESC
       LIMIT 1`,
      [org.id]
    );

    return {
      id: org.id,
      type: org.type,
      legalName: org.legal_name,
      displayName: org.display_name,
      regionPackId: org.region_pack_id,
      pfaLicenseNumber: org.pfa_license_number,
      pccRegistrationNumber: org.pcc_registration_number,
      secondaryRegistrationNo: org.secondary_registration_no,
      contactPhone: org.contact_phone,
      contactEmail: org.contact_email,
      verificationStatus: org.verification_status,
      verifiedAt: toIso(org.verified_at),
      verificationExpiresAt: toIso(org.verification_expires_at),
      autoAcceptVerifiedNgos: org.auto_accept_verified_ngos,
      aiAssistantOptIn: org.ai_assistant_opt_in,
      whatsappWebhookUrl: org.whatsapp_webhook_url,
      suspensionReason: org.suspension_reason,
      latestRejectionReason:
        org.verification_status === "REJECTED" ? (rejRes.rows[0]?.reason ?? null) : null,
      primaryLocation,
      documents: docsRes.rows.map((d) => ({
        id: d.id,
        docType: d.doc_type,
        detectedMimeType: d.detected_mime_type,
        fileSizeBytes: d.file_size_bytes,
        sha256Checksum: d.sha256_checksum,
        status: d.status,
        issueDate: toIso(d.issue_date),
        expiresAt: toIso(d.expires_at),
        rejectionReason: d.rejection_reason,
        createdAt: toIso(d.created_at)!,
      })),
      createdAt: toIso(org.created_at)!,
      updatedAt: toIso(org.updated_at)!,
    };
  }

  async create(
    user: AuthenticatedUser,
    body: z.infer<typeof CreateOrganizationBodySchema>,
    correlationId?: string
  ): Promise<OrganizationDetailDto> {
    const fuzzed = fuzzPublicCoordinate(body.primaryLocation.lat, body.primaryLocation.lng);

    const client = await this.pool.connect();
    let orgRow: RawOrgRow;
    try {
      await client.query("BEGIN");

      // Pilot guardrail (T1.3): one active organization per user
      const existingMem = await client.query<{ id: string }>(
        `SELECT id FROM organization_members
         WHERE user_id = $1 AND member_status = 'ACTIVE'
         LIMIT 1`,
        [user.id]
      );
      if ((existingMem.rowCount ?? 0) > 0) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "You already belong to an active organization."
        );
      }

      const orgRes = await client.query<RawOrgRow>(
        `INSERT INTO organizations (
           type, legal_name, display_name, region_pack_id,
           pfa_license_number, pcc_registration_number, secondary_registration_no,
           contact_phone, contact_email, verification_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING_SUBMISSION')
         RETURNING *`,
        [
          body.type,
          body.legalName,
          body.displayName,
          body.regionPackId,
          body.pfaLicenseNumber ?? null,
          body.pccRegistrationNumber ?? null,
          body.secondaryRegistrationNo ?? null,
          body.contactPhone,
          body.contactEmail,
        ]
      );
      orgRow = orgRes.rows[0]!;

      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, org_role, member_status)
         VALUES ($1, $2, 'ORG_ADMIN', 'ACTIVE')`,
        [orgRow.id, user.id]
      );

      await client.query(
        `INSERT INTO organization_locations (
           organization_id, label, city, area_public_label, exact_address,
           pickup_instructions, location, public_location, is_primary, is_active
         )
         VALUES (
           $1, $2, $3, $4, $5, $6,
           ST_SetSRID(ST_MakePoint($7, $8), 4326),
           ST_SetSRID(ST_MakePoint($9, $10), 4326),
           true, true
         )`,
        [
          orgRow.id,
          body.primaryLocation.label,
          body.primaryLocation.city,
          body.primaryLocation.areaPublicLabel,
          body.primaryLocation.exactAddress,
          body.primaryLocation.pickupInstructions ?? null,
          body.primaryLocation.lng,
          body.primaryLocation.lat,
          fuzzed.lng,
          fuzzed.lat,
        ]
      );

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId: orgRow.id,
        action: "ORGANIZATION_CREATED",
        entityType: "organization",
        entityId: orgRow.id,
        correlationId,
        afterSummary: {
          type: orgRow.type,
          displayName: orgRow.display_name,
          verificationStatus: orgRow.verification_status,
        },
      });

      await client.query("COMMIT");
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

    return this.buildOrganizationDetail(orgRow, true);
  }

  async getMine(user: AuthenticatedUser): Promise<OrganizationDetailDto[]> {
    const res = await this.pool.query<RawOrgRow>(
      `SELECT o.*
       FROM organizations o
       JOIN organization_members m ON m.organization_id = o.id
       WHERE m.user_id = $1 AND m.member_status = 'ACTIVE'
       ORDER BY o.created_at DESC`,
      [user.id]
    );
    return Promise.all(res.rows.map((row) => this.buildOrganizationDetail(row, true)));
  }

  async getById(user: AuthenticatedUser, organizationId: string): Promise<OrganizationDetailDto> {
    const res = await this.pool.query<RawOrgRow>(
      `SELECT * FROM organizations WHERE id = $1`,
      [organizationId]
    );
    const org = res.rows[0];
    if (!org) {
      throw new AppException(404, "NOT_FOUND", "Organization not found.");
    }

    const canReadPrivate = this.isAdmin(user) || (await this.isMemberOf(user.id, organizationId));
    return this.buildOrganizationDetail(org, canReadPrivate);
  }

  async update(
    user: AuthenticatedUser,
    organizationId: string,
    body: z.infer<typeof UpdateOrganizationBodySchema>,
    correlationId?: string
  ): Promise<OrganizationDetailDto> {
    const isOrgAdmin = await this.isMemberOf(user.id, organizationId, "ORG_ADMIN");
    if (!isOrgAdmin && !this.isAdmin(user)) {
      throw new AppException(403, "FORBIDDEN", "Only an organization admin may update this organization.");
    }

    const client = await this.pool.connect();
    let updatedOrg: RawOrgRow;
    try {
      await client.query("BEGIN");
      const orgRes = await client.query<RawOrgRow>(
        `SELECT * FROM organizations WHERE id = $1 FOR UPDATE`,
        [organizationId]
      );
      const existing = orgRes.rows[0];
      if (!existing) {
        throw new AppException(404, "NOT_FOUND", "Organization not found.");
      }

      const touchingIdentityFields =
        body.legalName !== undefined ||
        body.pfaLicenseNumber !== undefined ||
        body.pccRegistrationNumber !== undefined ||
        body.secondaryRegistrationNo !== undefined;

      if (
        touchingIdentityFields &&
        !["PENDING_SUBMISSION", "REJECTED"].includes(existing.verification_status)
      ) {
        throw new AppException(
          409,
          "INVALID_STATE_TRANSITION",
          "Legal name and statutory licence numbers cannot be modified once under review, approved, or suspended."
        );
      }

      const sets: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      if (body.legalName !== undefined) {
        sets.push(`legal_name = $${idx++}`);
        values.push(body.legalName);
      }
      if (body.displayName !== undefined) {
        sets.push(`display_name = $${idx++}`);
        values.push(body.displayName);
      }
      if (body.pfaLicenseNumber !== undefined) {
        sets.push(`pfa_license_number = $${idx++}`);
        values.push(body.pfaLicenseNumber);
      }
      if (body.pccRegistrationNumber !== undefined) {
        sets.push(`pcc_registration_number = $${idx++}`);
        values.push(body.pccRegistrationNumber);
      }
      if (body.secondaryRegistrationNo !== undefined) {
        sets.push(`secondary_registration_no = $${idx++}`);
        values.push(body.secondaryRegistrationNo);
      }
      if (body.contactPhone !== undefined) {
        sets.push(`contact_phone = $${idx++}`);
        values.push(body.contactPhone);
      }
      if (body.contactEmail !== undefined) {
        sets.push(`contact_email = $${idx++}`);
        values.push(body.contactEmail);
      }
      if (body.autoAcceptVerifiedNgos !== undefined) {
        sets.push(`auto_accept_verified_ngos = $${idx++}`);
        values.push(body.autoAcceptVerifiedNgos);
      }

      if (sets.length > 0) {
        sets.push("updated_at = NOW()");
        values.push(organizationId);
        const updRes = await client.query<RawOrgRow>(
          `UPDATE organizations SET ${sets.join(", ")} WHERE id = $${idx} RETURNING *`,
          values
        );
        updatedOrg = updRes.rows[0]!;
      } else {
        updatedOrg = existing;
      }

      if (body.primaryLocation) {
        const loc = body.primaryLocation;
        const locSets: string[] = [];
        const locVals: unknown[] = [];
        let lIdx = 1;

        if (loc.label !== undefined) {
          locSets.push(`label = $${lIdx++}`);
          locVals.push(loc.label);
        }
        if (loc.city !== undefined) {
          locSets.push(`city = $${lIdx++}`);
          locVals.push(loc.city);
        }
        if (loc.areaPublicLabel !== undefined) {
          locSets.push(`area_public_label = $${lIdx++}`);
          locVals.push(loc.areaPublicLabel);
        }
        if (loc.exactAddress !== undefined) {
          locSets.push(`exact_address = $${lIdx++}`);
          locVals.push(loc.exactAddress);
        }
        if (loc.pickupInstructions !== undefined) {
          locSets.push(`pickup_instructions = $${lIdx++}`);
          locVals.push(loc.pickupInstructions);
        }
        if (loc.lat !== undefined && loc.lng !== undefined) {
          const fuzzed = fuzzPublicCoordinate(loc.lat, loc.lng);
          locSets.push(`location = ST_SetSRID(ST_MakePoint($${lIdx++}, $${lIdx++}), 4326)`);
          locVals.push(loc.lng, loc.lat);
          locSets.push(`public_location = ST_SetSRID(ST_MakePoint($${lIdx++}, $${lIdx++}), 4326)`);
          locVals.push(fuzzed.lng, fuzzed.lat);
        }

        if (locSets.length > 0) {
          locSets.push("updated_at = NOW()");
          locVals.push(organizationId);
          await client.query(
            `UPDATE organization_locations
             SET ${locSets.join(", ")}
             WHERE organization_id = $${lIdx} AND is_primary = true`,
            locVals
          );
        }
      }

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId,
        action: "ORGANIZATION_UPDATED",
        entityType: "organization",
        entityId: organizationId,
        correlationId,
        afterSummary: {
          displayName: updatedOrg.display_name,
          verificationStatus: updatedOrg.verification_status,
        },
      });

      await client.query("COMMIT");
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

    return this.buildOrganizationDetail(updatedOrg, true);
  }

  async updateSettings(
    user: AuthenticatedUser,
    organizationId: string,
    body: z.infer<typeof UpdateOrganizationSettingsBodySchema>,
    correlationId?: string
  ): Promise<OrganizationDetailDto> {
    const isOrgAdmin = await this.isMemberOf(user.id, organizationId, "ORG_ADMIN");
    if (!isOrgAdmin && !this.isAdmin(user)) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only an organization admin may update organization settings."
      );
    }

    const client = await this.pool.connect();
    let updatedOrg: RawOrgRow;
    try {
      await client.query("BEGIN");
      const orgRes = await client.query<RawOrgRow>(
        `SELECT * FROM organizations WHERE id = $1 FOR UPDATE`,
        [organizationId]
      );
      const existing = orgRes.rows[0];
      if (!existing) {
        throw new AppException(404, "NOT_FOUND", "Organization not found.");
      }

      const sets: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      if (body.aiAssistantOptIn !== undefined) {
        sets.push(`ai_assistant_opt_in = $${idx++}`);
        values.push(body.aiAssistantOptIn);
      }
      if (body.autoAcceptVerifiedNgos !== undefined) {
        sets.push(`auto_accept_verified_ngos = $${idx++}`);
        values.push(body.autoAcceptVerifiedNgos);
      }
      if (body.whatsappWebhookUrl !== undefined) {
        sets.push(`whatsapp_webhook_url = $${idx++}`);
        values.push(body.whatsappWebhookUrl);
      }

      sets.push("updated_at = NOW()");
      values.push(organizationId);

      const updRes = await client.query<RawOrgRow>(
        `UPDATE organizations SET ${sets.join(", ")} WHERE id = $${idx} RETURNING *`,
        values
      );
      updatedOrg = updRes.rows[0]!;

      await this.auditService.record(client, {
        actorId: user.id,
        organizationId,
        action: "ORGANIZATION_SETTINGS_UPDATED",
        entityType: "organization",
        entityId: organizationId,
        correlationId,
        beforeSummary: {
          aiAssistantOptIn: existing.ai_assistant_opt_in,
          autoAcceptVerifiedNgos: existing.auto_accept_verified_ngos,
          hasWhatsappWebhookUrl: Boolean(existing.whatsapp_webhook_url),
        },
        afterSummary: {
          aiAssistantOptIn: updatedOrg.ai_assistant_opt_in,
          autoAcceptVerifiedNgos: updatedOrg.auto_accept_verified_ngos,
          hasWhatsappWebhookUrl: Boolean(updatedOrg.whatsapp_webhook_url),
        },
      });

      await client.query("COMMIT");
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

    return this.buildOrganizationDetail(updatedOrg, true);
  }
}
