import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
export { GetObjectCommand, PutObjectCommand, S3Client };
import { Inject, Injectable, Optional } from "@nestjs/common";
import type pg from "pg";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveComplianceYamlPath(): string {
  const candidates = [
    process.env.FOODLOOP_CONFIGS_DIR
      ? path.resolve(process.env.FOODLOOP_CONFIGS_DIR, "compliance_punjab.yaml")
      : null,
    path.resolve(__dirname, "../../../../configs/compliance_punjab.yaml"),
    path.resolve(process.cwd(), "configs/compliance_punjab.yaml"),
  ].filter((p): p is string => Boolean(p));

  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]!;
}

export const WORKER_S3_CLIENT = Symbol("WORKER_S3_CLIENT");

export interface RetentionPolicyDays {
  rejectedApplicationDays: number;
  closedOrSuspendedOrgDays: number;
}

export interface RetentionPurgeSummary {
  stampedRejected: number;
  stampedSuspended: number;
  purged: number;
  failed: number;
}

export function loadPunjabRetentionPolicy(): RetentionPolicyDays {
  const raw = fs.readFileSync(resolveComplianceYamlPath(), "utf8");
  const rejectedMatch = raw.match(/rejected_application_documents_days:\s*(\d+)/);
  const suspendedMatch = raw.match(/closed_or_suspended_org_documents_days:\s*(\d+)/);
  const rejectedApplicationDays = rejectedMatch?.[1] ? Number(rejectedMatch[1]) : 90;
  const closedOrSuspendedOrgDays = suspendedMatch?.[1] ? Number(suspendedMatch[1]) : 365;
  return { rejectedApplicationDays, closedOrSuspendedOrgDays };
}

function createDefaultS3Client(): S3Client {
  return new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || "http://127.0.0.1:8333",
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") !== "false",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY || "foodloop_s3",
      secretAccessKey: process.env.S3_SECRET_KEY || "foodloop_s3_dev_secret",
    },
  });
}

interface DueDocRow {
  id: string;
  organization_id: string;
  doc_type: string;
  private_object_key: string;
  sha256_checksum: string;
}

/**
 * PECA Data Minimization Document Retention Purge Worker (T3.8, configs/compliance_punjab.yaml).
 * - Stamps `purge_after_at` on verification_documents belonging to REJECTED (90d) or SUSPENDED (365d) orgs.
 * - Deletes due private objects from S3 OUTSIDE any DB transaction (ADR-005), then removes the DB row
 *   and records an immutable `VERIFICATION_DOCUMENT_PURGED` audit_logs entry inside a short transaction.
 */
@Injectable()
export class RetentionPurgeService {
  constructor(
    @Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool,
    @Optional() @Inject(WORKER_S3_CLIENT) private readonly customS3?: S3Client
  ) {}

  async runPurge(batchLimit = 50): Promise<RetentionPurgeSummary> {
    const policy = loadPunjabRetentionPolicy();

    // 1. Stamp purge_after_at for REJECTED & SUSPENDED organizations when not already set
    const stampRej = await this.pool.query(
      `UPDATE verification_documents vd
       SET purge_after_at = o.updated_at + make_interval(days => $1)
       FROM organizations o
       WHERE vd.organization_id = o.id
         AND vd.purge_after_at IS NULL
         AND o.verification_status = 'REJECTED'`,
      [policy.rejectedApplicationDays]
    );
    const stampSusp = await this.pool.query(
      `UPDATE verification_documents vd
       SET purge_after_at = o.updated_at + make_interval(days => $1)
       FROM organizations o
       WHERE vd.organization_id = o.id
         AND vd.purge_after_at IS NULL
         AND o.verification_status = 'SUSPENDED'`,
      [policy.closedOrSuspendedOrgDays]
    );

    // 2. Read due candidates unlocked (no external I/O inside a DB transaction — ADR-005)
    const dueRes = await this.pool.query<DueDocRow>(
      `SELECT id, organization_id, doc_type, private_object_key, sha256_checksum
       FROM verification_documents
       WHERE purge_after_at IS NOT NULL
         AND purge_after_at <= NOW()
       ORDER BY purge_after_at ASC
       LIMIT $1`,
      [batchLimit]
    );

    const bucket = process.env.S3_BUCKET_PRIVATE_DOCS || "foodloop-private-docs";
    const s3 = this.customS3 ?? createDefaultS3Client();

    let purged = 0;
    let failed = 0;

    for (const doc of dueRes.rows) {
      try {
        // Delete private object from S3 FIRST, outside any DB transaction
        await s3.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: doc.private_object_key,
          })
        );

        const client = await this.pool.connect();
        try {
          await client.query("BEGIN");
          const del = await client.query<{ id: string }>(
            `DELETE FROM verification_documents
             WHERE id = $1 AND purge_after_at <= NOW()
             RETURNING id`,
            [doc.id]
          );
          if (del.rows.length === 1) {
            await client.query(
              `INSERT INTO audit_logs (
                 actor_id, organization_id, action, entity_type, entity_id,
                 correlation_id, reason, after_summary
               )
               VALUES (
                 NULL, $1, 'VERIFICATION_DOCUMENT_PURGED', 'verification_document', $2,
                 $3, 'PECA document retention window elapsed', $4::jsonb
               )`,
              [
                doc.organization_id,
                doc.id,
                randomUUID(),
                JSON.stringify({
                  docType: doc.doc_type,
                  sha256Checksum: doc.sha256_checksum,
                  purgedFromPrivateBucket: true,
                }),
              ]
            );
            purged += 1;
          }
          await client.query("COMMIT");
        } catch (dbErr) {
          try {
            await client.query("ROLLBACK");
          } catch {
            // ignore
          }
          throw dbErr;
        } finally {
          client.release();
        }
      } catch {
        failed += 1;
      }
    }

    return {
      stampedRejected: stampRej.rowCount ?? 0,
      stampedSuspended: stampSusp.rowCount ?? 0,
      purged,
      failed,
    };
  }
}
