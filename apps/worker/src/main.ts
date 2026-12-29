import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ExpirySweepService } from "./expiry/expiry-sweep.service.js";
import { WorkerModule } from "./worker.module.js";

const SWEEP_INTERVAL_MS = 60_000; // configs/reservation_policy.yaml: sweep_interval_seconds: 60

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();

  const sweepService = app.get(ExpirySweepService);
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await sweepService.runSweep();
    } catch (err) {
      console.error("[worker:expiry-sweep] Sweep error:", err);
    } finally {
      running = false;
    }
  };

  const interval = setInterval(() => void tick(), SWEEP_INTERVAL_MS);
  void tick();

  const shutdown = async () => {
    clearInterval(interval);
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void bootstrap();
