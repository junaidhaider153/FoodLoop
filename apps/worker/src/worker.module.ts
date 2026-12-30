import { Module } from "@nestjs/common";
import { WorkerDatabaseModule } from "./database/worker-database.module.js";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";
import { OutboxDispatcherService } from "./outbox/outbox-dispatcher.service.js";
import { SmtpOutboxChannel } from "./outbox/smtp-outbox.channel.js";
import { WebPushOutboxChannel } from "./outbox/web-push-outbox.channel.js";
import { WhatsappWebhookChannel } from "./outbox/whatsapp-webhook.channel.js";
import { RetentionPurgeService } from "./retention/retention-purge.service.js";

/**
 * Standalone NestJS background worker:
 * - Expiry sweep & idempotency cleanup (T2.7, every 60s)
 * - Transactional outbox dispatcher (T2.6, every 5s)
 * - PECA document retention purge (T3.8, every 1h)
 */
@Module({
  imports: [WorkerDatabaseModule],
  providers: [
    ExpirySweepService,
    SmtpOutboxChannel,
    WebPushOutboxChannel,
    WhatsappWebhookChannel,
    OutboxDispatcherService,
    RetentionPurgeService,
  ],
  exports: [ExpirySweepService, OutboxDispatcherService, RetentionPurgeService],
})
export class WorkerModule {}
