import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { AuditModule } from "./modules/audit/audit.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { EmailModule } from "./modules/email/email.module.js";
import { ReservationsModule } from "./modules/reservations/reservations.module.js";
import { StorageModule } from "./modules/storage/storage.module.js";

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EmailModule,
    StorageModule,
    AuthModule,
    ReservationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
