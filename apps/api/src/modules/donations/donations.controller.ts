import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  CreateDonationBodySchema,
  UpdateDonationBodySchema,
  WithdrawDonationBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { DonationsService } from "./donations.service.js";

function parsePositiveInt(val: string | undefined, fallback: number, max: number): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags("donations")
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class DonationsController {
  constructor(private readonly donationsService: DonationsService) {}

  @Get("categories")
  @ApiOperation({ summary: "List Punjab food categories and 15% shelf-life rule flags" })
  listCategories() {
    return this.donationsService.listCategories();
  }

  @Post("donations")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create a DRAFT surplus food donation listing (verified donor)" })
  createDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreateDonationBodySchema))
    body: z.infer<typeof CreateDonationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.donationsService.createDraft(user, body, req.correlationId);
  }

  @Get("donations/mine")
  @ApiOperation({ summary: "List own donor organization listings across all statuses" })
  listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query("status") status?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.donationsService.listMine(user, {
      status,
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 50),
    });
  }

  @Get("donations/:id")
  @ApiOperation({ summary: "Get donation detail (exact address redacted unless owner, admin, or accepted NGO)" })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: CorrelatedRequest
  ) {
    return this.donationsService.getById(user, id, req.correlationId);
  }

  @Patch("donations/:id")
  @ApiOperation({ summary: "Edit DRAFT donation (or description only on PUBLISHED)" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateDonationBodySchema))
    body: z.infer<typeof UpdateDonationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.donationsService.update(user, id, body, req.correlationId);
  }

  @Post("donations/:id/publish")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Publish DRAFT donation after revalidating donor status, deadlines & 15% PFA rule" })
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() req: CorrelatedRequest
  ) {
    return this.donationsService.publish(user, id, req.correlationId);
  }

  @Post("donations/:id/withdraw")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Withdraw PUBLISHED donation and cancel unhanded-over reservations (TDD §8)" })
  withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(WithdrawDonationBodySchema))
    body: z.infer<typeof WithdrawDonationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    return this.donationsService.withdraw(user, id, body, req.correlationId);
  }
}
