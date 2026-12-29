import { Module } from "@nestjs/common";

/**
 * Standalone NestJS worker shell (T0.1).
 * Expiry sweep (T2.7) and transactional outbox dispatcher (T2.6) are added in Phases 1–2.
 */
@Module({})
export class WorkerModule {}
