import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import { DATABASE_POOL } from "../../database/database.module.js";

export type Queryable = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;

export interface AuditLogInput {
  actorId?: string | null;
  organizationId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  correlationId?: string;
  reason?: string | null;
  beforeSummary?: Record<string, unknown> | null;
  afterSummary?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async record(executor: Queryable | null, entry: AuditLogInput): Promise<void> {
    const db = executor ?? this.pool;
    await db.query(
      `INSERT INTO audit_logs (
         actor_id, organization_id, action, entity_type, entity_id,
         correlation_id, reason, before_summary, after_summary
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
      [
        entry.actorId ?? null,
        entry.organizationId ?? null,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.correlationId ?? randomUUID(),
        entry.reason ?? null,
        entry.beforeSummary ? JSON.stringify(entry.beforeSummary) : null,
        entry.afterSummary ? JSON.stringify(entry.afterSummary) : null,
      ]
    );
  }
}
