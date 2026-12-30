import { Inject, Injectable, Optional } from "@nestjs/common";
import type pg from "pg";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";
import type { OutboxJob } from "./notification-channel.interface.js";
import { SmtpOutboxChannel } from "./smtp-outbox.channel.js";
import { WebPushOutboxChannel } from "./web-push-outbox.channel.js";
import { WhatsappWebhookChannel } from "./whatsapp-webhook.channel.js";

/**
 * Policy constants matching configs/reservation_policy.yaml: outbox_worker
 */
const DEFAULT_BATCH_SIZE = 50;
const VISIBILITY_TIMEOUT_SECONDS = 120;
const MAX_ATTEMPTS = 5;
const BACKOFF_BASE_SECONDS = 15; // 15s, 30s, 60s, 120s -> DEAD_LETTER on 5th attempt

export interface OutboxDispatchSummary {
  claimed: number;
  delivered: number;
  retried: number;
  deadLettered: number;
}

interface RawOutboxRow {
  id: string;
  event_key: string;
  channel: "IN_APP" | "EMAIL" | "WEB_PUSH" | "WEBHOOK";
  recipient_user_id: string;
  payload: Record<string, unknown>;
  attempts: number;
}

/**
 * Transactional Outbox Dispatcher (TDD §5.2, ADR-005, T2.6).
 * Claims batches via FOR UPDATE SKIP LOCKED with 120s locked_until visibility timeout,
 * commits the claim BEFORE invoking external SMTP/Web Push channels, and schedules
 * exponential backoff up to 5 attempts before DEAD_LETTER.
 */
@Injectable()
export class OutboxDispatcherService {
  constructor(
    @Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly smtpChannel: SmtpOutboxChannel,
    private readonly webPushChannel: WebPushOutboxChannel,
    @Optional() private readonly webhookChannel?: WhatsappWebhookChannel
  ) {}

  private async claimBatch(batchSize: number): Promise<OutboxJob[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query<RawOutboxRow>(
        `WITH claimed AS (
           SELECT id FROM notification_outbox
           WHERE (status IN ('PENDING', 'FAILED_RETRY') AND next_attempt_at <= NOW())
              OR (status = 'PROCESSING' AND locked_until <= NOW())
           ORDER BY created_at ASC
           LIMIT $1
           FOR UPDATE SKIP LOCKED
         )
         UPDATE notification_outbox o
         SET status = 'PROCESSING',
             locked_until = NOW() + make_interval(secs => $2),
             attempts = o.attempts + 1
         FROM claimed
         WHERE o.id = claimed.id
         RETURNING o.id, o.event_key, o.channel, o.recipient_user_id, o.payload, o.attempts`,
        [batchSize, VISIBILITY_TIMEOUT_SECONDS]
      );
      await client.query("COMMIT");

      return res.rows.map((r) => ({
        id: r.id,
        eventKey: r.event_key,
        channel: r.channel,
        recipientUserId: r.recipient_user_id,
        payload: r.payload,
        attempts: r.attempts,
      }));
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

  private async dispatchOne(job: OutboxJob): Promise<void> {
    if (job.channel === "EMAIL") {
      await this.smtpChannel.deliver(job);
      return;
    }
    if (job.channel === "WEB_PUSH") {
      await this.webPushChannel.deliver(job);
      return;
    }
    if (job.channel === "WEBHOOK") {
      await this.webhookChannel?.deliver(job);
      return;
    }
    // IN_APP is written directly in the business transaction (ADR-023)
  }

  async dispatchBatch(batchSize = DEFAULT_BATCH_SIZE): Promise<OutboxDispatchSummary> {
    const claimed = await this.claimBatch(batchSize);
    let delivered = 0;
    let retried = 0;
    let deadLettered = 0;

    // External network I/O strictly OUTSIDE any open DB transaction (ADR-005)
    for (const job of claimed) {
      try {
        await this.dispatchOne(job);
        await this.pool.query(
          `UPDATE notification_outbox
           SET status = 'DELIVERED',
               delivered_at = NOW(),
               locked_until = NULL,
               last_error = NULL
           WHERE id = $1`,
          [job.id]
        );
        delivered += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (job.attempts >= MAX_ATTEMPTS) {
          await this.pool.query(
            `UPDATE notification_outbox
             SET status = 'DEAD_LETTER',
                 locked_until = NULL,
                 last_error = $2
             WHERE id = $1`,
            [job.id, message.slice(0, 1000)]
          );
          deadLettered += 1;
        } else {
          const backoffSeconds = BACKOFF_BASE_SECONDS * Math.pow(2, job.attempts - 1);
          await this.pool.query(
            `UPDATE notification_outbox
             SET status = 'FAILED_RETRY',
                 locked_until = NULL,
                 next_attempt_at = NOW() + make_interval(secs => $2),
                 last_error = $3
             WHERE id = $1`,
            [job.id, backoffSeconds, message.slice(0, 1000)]
          );
          retried += 1;
        }
      }
    }

    return {
      claimed: claimed.length,
      delivered,
      retried,
      deadLettered,
    };
  }
}
