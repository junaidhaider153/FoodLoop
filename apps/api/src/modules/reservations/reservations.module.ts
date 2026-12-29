import { Module } from "@nestjs/common";
import { ReservationEngineService } from "./reservation-engine.service.js";
import { ReservationsController } from "./reservations.controller.js";

@Module({
  controllers: [ReservationsController],
  providers: [ReservationEngineService],
  exports: [ReservationEngineService],
})
export class ReservationsModule {}
