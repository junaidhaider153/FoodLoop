import { Module } from "@nestjs/common";
import { AdminDisputesController } from "./admin-disputes.controller.js";
import { AdminDisputesService } from "./admin-disputes.service.js";
import { AdminVerificationController } from "./admin-verification.controller.js";
import { AdminVerificationService } from "./admin-verification.service.js";

@Module({
  controllers: [AdminVerificationController, AdminDisputesController],
  providers: [AdminVerificationService, AdminDisputesService],
  exports: [AdminVerificationService, AdminDisputesService],
})
export class AdminModule {}
