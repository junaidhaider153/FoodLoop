import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";
import { OutboxDispatcherService } from "./outbox/outbox-dispatcher.service.js";
import { WorkerModule } from "./worker.module.js";

const SWEEP_INTERVAL_MS = 60_000; // configs/reservation_policy.yaml: expiry_worker.sweep_interval_seconds
const OUTBOX_POLL_INTERVAL_MS = 5_000; // configs/reservation_policy.yaml: outbox_worker.poll_interval_ms

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();

  const sweepService = app.get(ExpirySweepService);
  const outboxService = app.get(OutboxDispatcherService);
  let sweepRunning = false;
  let outboxRunning = false;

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

  const sweepTimer = setInterval(() => void runSweepTick(), SWEEP_INTERVAL_MS);
  const outboxTimer = setInterval(() => void runOutboxTick(), OUTBOX_POLL_INTERVAL_MS);
  void runSweepTick();
  void runOutboxTick();

  const shutdown = async () => {
    clearInterval(sweepTimer);
    clearInterval(outboxTimer);
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void bootstrap();
