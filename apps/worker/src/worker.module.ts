import { Module } from "@nestjs/common";
import { WorkerDatabaseModule } from "./database/worker-database.module.js";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";
import { OutboxDispatcherService } from "./outbox/outbox-dispatcher.service.js";
import { SmtpOutboxChannel } from "./outbox/smtp-outbox.channel.js";
import { WebPushOutboxChannel } from "./outbox/web-push-outbox.channel.js";

/**
 * Standalone NestJS background worker:
 * - Expiry sweep & idempotency cleanup (T2.7, every 60s)
 * - Transactional outbox dispatcher (T2.6, every 5s)
 */
@Module({
  imports: [WorkerDatabaseModule],
  providers: [
    ExpirySweepService,
    SmtpOutboxChannel,
    WebPushOutboxChannel,
    OutboxDispatcherService,
  ],
  exports: [ExpirySweepService, OutboxDispatcherService],
})
export class WorkerModule {}
