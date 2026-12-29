import type https from "node:https";
import { Inject, Injectable, Optional } from "@nestjs/common";
import type pg from "pg";
import * as webpush from "web-push";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";
import type { NotificationChannel, OutboxJob } from "./notification-channel.interface.js";

export const WEB_PUSH_HTTPS_AGENT = Symbol("WEB_PUSH_HTTPS_AGENT");

interface PushSubRow {
  id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
}

interface WebPushError {
  statusCode?: number;
  message?: string;
}

export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  return webpush.generateVAPIDKeys();
}

@Injectable()
export class WebPushOutboxChannel implements NotificationChannel {
  readonly channel = "WEB_PUSH" as const;

  constructor(
    @Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool,
    @Optional() @Inject(WEB_PUSH_HTTPS_AGENT) private readonly httpsAgent?: https.Agent
  ) {}

  async deliver(job: OutboxJob): Promise<void> {
    const subsRes = await this.pool.query<PushSubRow>(
      `SELECT id, endpoint, p256dh_key, auth_key
       FROM push_subscriptions
       WHERE user_id = $1`,
      [job.recipientUserId]
    );
    if (subsRes.rows.length === 0) {
      return;
    }

    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:ops@foodloop.local";
    if (!publicKey || !privateKey) {
      throw new Error("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured for WEB_PUSH delivery.");
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const payloadJson = JSON.stringify({
      title: typeof job.payload.title === "string" ? job.payload.title : "FoodLoop",
      body:
        typeof job.payload.body === "string"
          ? job.payload.body
          : `Update: ${String(job.payload.event ?? "NOTIFICATION")}`,
      url: typeof job.payload.url === "string" ? job.payload.url : "/",
      ...job.payload,
    });

    const transientErrors: Error[] = [];
    for (const sub of subsRes.rows) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh_key,
              auth: sub.auth_key,
            },
          },
          payloadJson,
          this.httpsAgent ? { TTL: 3600, agent: this.httpsAgent } : { TTL: 3600 }
        );
      } catch (err) {
        const pushErr = err as WebPushError;
        // Permanently gone/expired browser subscription -> remove cleanly without failing delivery
        if (pushErr.statusCode === 404 || pushErr.statusCode === 410) {
          await this.pool.query(`DELETE FROM push_subscriptions WHERE id = $1`, [sub.id]);
          continue;
        }
        transientErrors.push(err instanceof Error ? err : new Error(String(err)));
      }
    }

    if (transientErrors.length > 0) {
      throw transientErrors[0]!;
    }
  }
}
