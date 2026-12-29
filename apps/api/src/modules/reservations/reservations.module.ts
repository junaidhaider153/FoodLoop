import { Module } from "@nestjs/common";
import { ReservationEngineService } from "./reservation-engine.service.js";

@Module({
  providers: [ReservationEngineService],
  exports: [ReservationEngineService],
})
export class ReservationsModule {}
