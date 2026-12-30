import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";
import { OutboxDispatcherService } from "./outbox/outbox-dispatcher.service.js";
import { RetentionPurgeService } from "./retention/retention-purge.service.js";
import { WorkerModule } from "./worker.module.js";

const SWEEP_INTERVAL_MS = 60_000; // configs/reservation_policy.yaml: expiry_worker.sweep_interval_seconds
const OUTBOX_POLL_INTERVAL_MS = 5_000; // configs/reservation_policy.yaml: outbox_worker.poll_interval_ms
const RETENTION_INTERVAL_MS = 3_600_000; // hourly PECA document retention purge (T3.8)

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();

  const sweepService = app.get(ExpirySweepService);
  const outboxService = app.get(OutboxDispatcherService);
  const retentionService = app.get(RetentionPurgeService);
  let sweepRunning = false;
  let outboxRunning = false;
  let retentionRunning = false;

  const runSweepTick = async () => {
    if (sweepRunning) return;
    sweepRunning = true;
    try {
      await sweepService.runSweep();
    } catch (err) {
      console.error("[worker:expiry-sweep] Sweep error:", err);
    } finally {
      sweepRunning = false;
    }
  };

  const runOutboxTick = async () => {
    if (outboxRunning) return;
    outboxRunning = true;
    try {
      await outboxService.dispatchBatch();
    } catch (err) {
      console.error("[worker:outbox] Dispatch error:", err);
    } finally {
      outboxRunning = false;
    }
  };

  const runRetentionTick = async () => {
    if (retentionRunning) return;
    retentionRunning = true;
    try {
      await retentionService.runPurge();
    } catch (err) {
      console.error("[worker:retention-purge] Purge error:", err);
    } finally {
      retentionRunning = false;
    }
  };

  const sweepTimer = setInterval(() => void runSweepTick(), SWEEP_INTERVAL_MS);
  const outboxTimer = setInterval(() => void runOutboxTick(), OUTBOX_POLL_INTERVAL_MS);
  const retentionTimer = setInterval(() => void runRetentionTick(), RETENTION_INTERVAL_MS);
  void runSweepTick();
  void runOutboxTick();
  void runRetentionTick();

  const shutdown = async () => {
    clearInterval(sweepTimer);
    clearInterval(outboxTimer);
    clearInterval(retentionTimer);
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void bootstrap();
