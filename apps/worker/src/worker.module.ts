import { Module } from "@nestjs/common";
import { WorkerDatabaseModule } from "./database/worker-database.module.js";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";

/**
 * Standalone NestJS background worker (T0.1 + T2.7).
 * Transactional outbox dispatcher (T2.6) is added in Phase 2.
 */
@Module({
  imports: [WorkerDatabaseModule],
  providers: [ExpirySweepService],
  exports: [ExpirySweepService],
})
export class WorkerModule {}
