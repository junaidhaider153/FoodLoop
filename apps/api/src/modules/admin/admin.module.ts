import { Module } from "@nestjs/common";
import { AdminVerificationController } from "./admin-verification.controller.js";
import { AdminVerificationService } from "./admin-verification.service.js";

@Module({
  controllers: [AdminVerificationController],
  providers: [AdminVerificationService],
  exports: [AdminVerificationService],
})
export class AdminModule {}
