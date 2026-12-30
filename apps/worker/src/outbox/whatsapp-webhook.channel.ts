import { createHmac } from "node:crypto";
import { Inject, Injectable, Optional } from "@nestjs/common";
import type pg from "pg";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";
import type { NotificationChannel, OutboxJob } from "./notification-channel.interface.js";

const WEBHOOK_TIMEOUT_MS = 8_000;

export interface WhatsappWebhookConfig {
  webhookUrl?: string;
  accessToken?: string;
  hmacSecret?: string;
}

export const WHATSAPP_WEBHOOK_CONFIG = Symbol("WHATSAPP_WEBHOOK_CONFIG");

function isAllowedWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Opt-in WhatsApp / Webhook Outbox Channel (Phase 4 T4.4, ADR-005, ADR-008).
 * - Strictly zero cloud dependency: when WHATSAPP_WEBHOOK_URL and org webhook are blank,
 *   acts as a safe no-op without throwing or logging PII.
 * - Never includes bearer tokens, secrets, or personal identifiers in error messages.
 */
@Injectable()
export class WhatsappWebhookChannel implements NotificationChannel {
  readonly channel = "WEBHOOK" as const;

  constructor(
    @Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool,
    @Optional() @Inject(WHATSAPP_WEBHOOK_CONFIG) private readonly config?: WhatsappWebhookConfig
  ) {}

  private async resolveTargetUrl(job: OutboxJob): Promise<string | null> {
    const orgId =
      typeof job.payload.organizationId === "string" ? job.payload.organizationId : null;
    if (orgId) {
      const orgRes = await this.pool.query<{ whatsapp_webhook_url: string | null }>(
        `SELECT whatsapp_webhook_url FROM organizations WHERE id = $1`,
        [orgId]
      );
      const orgUrl = orgRes.rows[0]?.whatsapp_webhook_url?.trim();
      if (orgUrl) return orgUrl;
    }

    const envUrl = (this.config?.webhookUrl ?? process.env.WHATSAPP_WEBHOOK_URL ?? "").trim();
    return envUrl.length > 0 ? envUrl : null;
  }

  async deliver(job: OutboxJob): Promise<void> {
    const targetUrl = await this.resolveTargetUrl(job);
    if (!targetUrl) {
      // Unconfigured opt-in channel: safe no-op
      return;
    }

    if (!isAllowedWebhookUrl(targetUrl)) {
      throw new Error("Webhook delivery aborted: target URL scheme is not allowed.");
    }

    // PECA data minimization: emit minimal structured event envelope only (zero raw secrets/PII)
    const bodyObject = {
      eventKey: job.eventKey,
      event: typeof job.payload.event === "string" ? job.payload.event : "NOTIFICATION",
      donationId: typeof job.payload.donationId === "string" ? job.payload.donationId : undefined,
      reservationId:
        typeof job.payload.reservationId === "string" ? job.payload.reservationId : undefined,
      title: typeof job.payload.title === "string" ? job.payload.title : undefined,
      message: typeof job.payload.message === "string" ? job.payload.message : undefined,
      locale: typeof job.payload.locale === "string" ? job.payload.locale : "en",
      sentAt: new Date().toISOString(),
    };
    const bodyText = JSON.stringify(bodyObject);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-FoodLoop-Event-Key": job.eventKey,
    };

    const accessToken = (this.config?.accessToken ?? process.env.WHATSAPP_ACCESS_TOKEN ?? "").trim();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const hmacSecret = (
      this.config?.hmacSecret ??
      process.env.WHATSAPP_WEBHOOK_HMAC_SECRET ??
      ""
    ).trim();
    if (hmacSecret) {
      const digest = createHmac("sha256", hmacSecret).update(bodyText).digest("hex");
      headers["X-FoodLoop-Signature"] = `sha256=${digest}`;
    }

    let response: Response;
    try {
      response = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: bodyText,
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
    } catch {
      throw new Error("Webhook delivery failed due to network error or timeout.");
    }

    if (!response.ok) {
      throw new Error(`Webhook endpoint returned HTTP ${response.status}.`);
    }
  }
}
