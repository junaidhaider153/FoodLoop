import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { ReservationsModule } from "./modules/reservations/reservations.module.js";

@Module({
  imports: [DatabaseModule, ReservationsModule],
  controllers: [HealthController],
})
export class AppModule {}
