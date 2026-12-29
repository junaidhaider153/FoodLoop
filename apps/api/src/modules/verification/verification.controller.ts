import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { memoryStorage } from "multer";
import { UploadVerificationDocumentFieldsSchema } from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { MAX_UPLOAD_BYTES } from "../storage/storage-provider.interface.js";
import { VerificationService } from "./verification.service.js";

@ApiTags("verification")
@ApiBearerAuth()
@Controller("organizations/:id/verification")
@UseGuards(AuthGuard)
export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  @Post("documents")
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Upload private verification document (multipart through API, <= 5 MB)" })
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    })
  )
  uploadDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) organizationId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body(new ZodValidationPipe(UploadVerificationDocumentFieldsSchema))
    body: z.infer<typeof UploadVerificationDocumentFieldsSchema>,
    @Req() req: CorrelatedRequest
  ) {
    if (!file || !file.buffer) {
      throw new AppException(400, "VALIDATION_ERROR", "A multipart file field named 'file' is required.");
    }
    return this.verificationService.uploadDocument(user, {
      organizationId,
      docType: body.docType,
      issueDate: body.issueDate,
      expiresAt: body.expiresAt,
      buffer: file.buffer,
      correlationId: req.correlationId,
    });
  }

  @Post("submit")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Submit or resubmit organization for Punjab PFA/PCC verification review" })
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) organizationId: string,
    @Req() req: CorrelatedRequest
  ) {
    return this.verificationService.submitForReview(user, organizationId, req.correlationId);
  }
}
