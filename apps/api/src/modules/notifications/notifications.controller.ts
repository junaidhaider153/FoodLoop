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
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CreatePushSubscriptionBodySchema } from "@foodloop/contracts";
import type { z } from "zod";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../auth/auth-provider.interface.js";
import { AuthGuard, CurrentUser } from "../auth/auth.guard.js";
import { NotificationsService } from "./notifications.service.js";

function parsePositiveInt(val: string | undefined, fallback: number, max: number): number {
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@ApiTags("notifications")
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get("notifications")
  @ApiOperation({ summary: "List personal in-app notification inbox" })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("unreadOnly") unreadOnly?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string
  ) {
    return this.notificationsService.listForUser(user, {
      unreadOnly: unreadOnly === "true",
      page: parsePositiveInt(page, 1, 1000),
      pageSize: parsePositiveInt(pageSize, 20, 50),
    });
  }

  @Patch("notifications/:id/read")
  @ApiOperation({ summary: "Mark a personal notification as read" })
  markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string
  ) {
    return this.notificationsService.markRead(user, id);
  }

  @Post("push-subscriptions")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Register or update browser PWA Web Push subscription" })
  registerPushSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(CreatePushSubscriptionBodySchema))
    body: z.infer<typeof CreatePushSubscriptionBodySchema>
  ) {
    return this.notificationsService.registerPushSubscription(user, body);
  }
}
