import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { AdminModule } from "./modules/admin/admin.module.js";
import { AiModule } from "./modules/ai/ai.module.js";
import { AuditModule } from "./modules/audit/audit.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { CollectionsModule } from "./modules/collections/collections.module.js";
import { DiscoveryModule } from "./modules/discovery/discovery.module.js";
import { DonationsModule } from "./modules/donations/donations.module.js";
import { EmailModule } from "./modules/email/email.module.js";
import { NotificationsModule } from "./modules/notifications/notifications.module.js";
import { OrganizationsModule } from "./modules/organizations/organizations.module.js";
import { ReportsModule } from "./modules/reports/reports.module.js";
import { ReservationsModule } from "./modules/reservations/reservations.module.js";
import { StorageModule } from "./modules/storage/storage.module.js";
import { VerificationModule } from "./modules/verification/verification.module.js";

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    EmailModule,
    StorageModule,
    NotificationsModule,
    AuthModule,
    OrganizationsModule,
    VerificationModule,
    AdminModule,
    // DiscoveryModule MUST register before DonationsModule so GET /donations/nearby precedes /donations/:id
    DiscoveryModule,
    DonationsModule,
    ReservationsModule,
    CollectionsModule,
    ReportsModule,
    AiModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
