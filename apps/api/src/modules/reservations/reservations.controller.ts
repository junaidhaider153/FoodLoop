import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  CreateReservationBodySchema,
  ReservationDecisionBodySchema,
} from "@foodloop/contracts";
import type { z } from "zod";
import { AppException } from "../../common/app-exception.js";
import type { CorrelatedRequest } from "../../common/api-exception.filter.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { RateLimit, RateLimitGuard } from "../auth/rate-limit.guard.js";
import { ReservationEngineService } from "./reservation-engine.service.js";

function parsePositiveInt(val: string | undefined, fallback: number, max: number): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags("reservations")
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard, RateLimitGuard)
export class ReservationsController {
  constructor(private readonly reservationEngine: ReservationEngineService) {}

  private isAdmin(user: AuthenticatedUser): boolean {
    return user.systemRole === "ADMIN" || user.systemRole === "SUPER_ADMIN";
  }

  @Post("donations/:id/reservations")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ bucket: "reservation_create", keyType: "org", limit: 20, windowSeconds: 60 })
  @ApiHeader({ name: "Idempotency-Key", required: true, description: "Unique UUIDv4 key for safe retries" })
  @ApiOperation({ summary: "Create an idempotent, row-locked reservation (verified NGO)" })
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) donationId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body(new ZodValidationPipe(CreateReservationBodySchema))
    body: z.infer<typeof CreateReservationBodySchema>,
    @Req() req: CorrelatedRequest
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length === 0) {
      throw new AppException(400, "VALIDATION_ERROR", "Idempotency-Key header is required.");
    }

    const ngoMem = user.memberships.find((m) => m.organizationType === "RECIPIENT_NGO");
    if (!ngoMem) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only recipient organizations may reserve surplus donations."
      );
    }

    const result = await this.reservationEngine.create({
      donationId,
      recipientOrganizationId: ngoMem.organizationId,
      actorId: user.id,
      idempotencyKey: idempotencyKey.trim(),
      requestedQuantity: body.requestedQuantity,
      collectorName: body.collectorName,
      collectorPhone: body.collectorPhone,
      correlationId: req.correlationId,
      endpoint: `POST /donations/${donationId}/reservations`,
    });

    return result.reservation;
  }

  @Get("reservations")
  @ApiOperation({ summary: "List incoming (donor) or outgoing (NGO) reservations for caller's organization" })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("status") status?: string,
    @Query("donationId") donationId?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.reservationEngine.listForOrgs({
      orgIds: user.memberships.map((m) => m.organizationId),
      isAdmin: this.isAdmin(user),
      status,
      donationId,
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 50),
    });
  }

  @Get("reservations/:id")
  @ApiOperation({ summary: "Get reservation detail (exact pickup address revealed on ACCEPTED/READY_FOR_PICKUP)" })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string
  ) {
    return this.reservationEngine.getDetailForOrgs({
      reservationId,
      orgIds: user.memberships.map((m) => m.organizationId),
      isAdmin: this.isAdmin(user),
    });
  }

  @Post("reservations/:id/accept")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Accept a pending REQUESTED reservation (owning donor)" })
  async accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Req() req: CorrelatedRequest
  ) {
    const parent = await this.reservationEngine.findReservationParent(reservationId);
    if (!parent) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }
    const donorMem = user.memberships.find((m) => m.organizationId === parent.donorOrganizationId);
    if (!donorMem) {
      throw new AppException(403, "FORBIDDEN", "Only the owning donor organization can accept this reservation.");
    }

    return this.reservationEngine.accept({
      donationId: parent.donationId,
      reservationId,
      donorOrganizationId: donorMem.organizationId,
      actorId: user.id,
      correlationId: req.correlationId,
    });
  }

  @Post("reservations/:id/decline")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Decline a pending REQUESTED reservation and release stock once (owning donor)" })
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Body(new ZodValidationPipe(ReservationDecisionBodySchema.optional()))
    body: z.infer<typeof ReservationDecisionBodySchema> | undefined,
    @Req() req: CorrelatedRequest
  ) {
    const parent = await this.reservationEngine.findReservationParent(reservationId);
    if (!parent) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }
    const donorMem = user.memberships.find((m) => m.organizationId === parent.donorOrganizationId);
    if (!donorMem) {
      throw new AppException(403, "FORBIDDEN", "Only the owning donor organization can decline this reservation.");
    }

    return this.reservationEngine.decline({
      donationId: parent.donationId,
      reservationId,
      donorOrganizationId: donorMem.organizationId,
      actorId: user.id,
      reason: body?.reason,
      correlationId: req.correlationId,
    });
  }

  @Post("reservations/:id/ready")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Mark an ACCEPTED reservation READY_FOR_PICKUP (owning donor)" })
  async markReady(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Req() req: CorrelatedRequest
  ) {
    const parent = await this.reservationEngine.findReservationParent(reservationId);
    if (!parent) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }
    const donorMem = user.memberships.find((m) => m.organizationId === parent.donorOrganizationId);
    if (!donorMem) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only the owning donor organization can mark this reservation ready."
      );
    }

    return this.reservationEngine.markReady({
      donationId: parent.donationId,
      reservationId,
      donorOrganizationId: donorMem.organizationId,
      actorId: user.id,
      correlationId: req.correlationId,
    });
  }

  @Post("reservations/:id/cancel")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Cancel a reservation and release stock once (donor or recipient; 409 after handover)" })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) reservationId: string,
    @Body(new ZodValidationPipe(ReservationDecisionBodySchema.optional()))
    body: z.infer<typeof ReservationDecisionBodySchema> | undefined,
    @Req() req: CorrelatedRequest
  ) {
    const parent = await this.reservationEngine.findReservationParent(reservationId);
    if (!parent) {
      throw new AppException(404, "NOT_FOUND", "Reservation not found.");
    }
    const partyMem = user.memberships.find(
      (m) =>
        m.organizationId === parent.donorOrganizationId ||
        m.organizationId === parent.recipientOrganizationId
    );
    if (!partyMem) {
      throw new AppException(
        403,
        "FORBIDDEN",
        "Only the donor or recipient organization may cancel this reservation."
      );
    }

    return this.reservationEngine.cancel({
      donationId: parent.donationId,
      reservationId,
      actorOrganizationId: partyMem.organizationId,
      actorId: user.id,
      reason: body?.reason,
      correlationId: req.correlationId,
    });
  }
}
