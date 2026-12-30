import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ResolveDisputeBodySchema } from "@foodloop/contracts";
import type { z } from "zod";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import {
  AuthGuard,
  CurrentUser,
  RequireSystemRoles,
  SystemRolesGuard,
} from "../auth/auth.guard.js";
import { AdminDisputesService } from "./admin-disputes.service.js";

function parsePositiveInt(val: string | undefined, fallback: number, max: number): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin/disputes")
@UseGuards(AuthGuard, SystemRolesGuard)
@RequireSystemRoles("ADMIN", "SUPER_ADMIN")
export class AdminDisputesController {
  constructor(private readonly disputesService: AdminDisputesService) {}

  @Get()
  @ApiOperation({ summary: "List disputed reservations with immutable collection_events timeline" })
  listDisputes(
    @Query("status") status?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.disputesService.listDisputes({
      status,
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 50),
    });
  }

  @Patch(":reservationId/resolve")
  @ApiOperation({ summary: "Resolve a DISPUTED reservation to COMPLETED or CANCELLED (TDD §4.3)" })
  resolveDispute(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("reservationId", new ParseUUIDPipe()) reservationId: string,
    @Body(new ZodValidationPipe(ResolveDisputeBodySchema))
    body: z.infer<typeof ResolveDisputeBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.disputesService.resolveDispute(admin, reservationId, body, req.correlationId);
  }
}
