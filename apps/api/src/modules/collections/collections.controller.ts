import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  ConfirmCollectionBodySchema,
  OpenDisputeBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { CollectionsService } from "./collections.service.js";

@ApiTags("collections")
@ApiBearerAuth()
@Controller("reservations/:id")
@UseGuards(AuthGuard)
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Post("pickup-pass")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Issue or rotate single-use delegated QR token + 6-digit PIN (recipient NGO only)" })
  issuePickupPass(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Req() req: CorrelatedRequest
  ) {
    return this.collectionsService.issuePickupPass(user, reservationId, req.correlationId);
  }

  @Post("collection/confirm")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Two-party handover & receipt confirmation + partial collection reconciliation" })
  confirmCollection(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Body(new ZodValidationPipe(ConfirmCollectionBodySchema))
    body: z.infer<typeof ConfirmCollectionBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.collectionsService.confirmCollection(user, reservationId, body, req.correlationId);
  }

  @Post("disputes")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Open a collection dispute (only permitted after donor handover confirmation)" })
  openDispute(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Body(new ZodValidationPipe(OpenDisputeBodySchema))
    body: z.infer<typeof OpenDisputeBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.collectionsService.openDispute(user, reservationId, body, req.correlationId);
  }
}
